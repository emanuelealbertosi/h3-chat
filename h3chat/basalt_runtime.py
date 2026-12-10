"""Locally linked Basalt models served by a private, H3-owned session."""
from __future__ import annotations

import json
import os
from pathlib import Path
import secrets
import socket
import time
import urllib.error
import urllib.request

from .downloads import Cancelled


def load_config(root):
    return json.loads((Path(root) / 'runtime/basalt/links.json').read_text(encoding='utf-8-sig'))


def runtime(config, row):
    config = config | row.get('runtime', {})
    release, cuda = (Path(config[key]) for key in ('release', 'cuda'))
    python = Path(config.get('python', release / '.venv/Scripts/python.exe'))
    engine = release / 'bin/basalt.exe'
    if not all(p.is_absolute() and p.is_file() for p in (python, engine, release / 'serve/server.py', cuda / 'cudart64_13.dll')):
        raise ValueError('Runtime Basalt o CUDA 13 non disponibile.')
    return release, cuda, python, engine


def discover(root):
    if os.name != 'nt':
        return []
    try:
        config = load_config(root)
    except (OSError, ValueError, KeyError, TypeError):
        return []
    models = []
    for row in config.get('models', []):
        try:
            runtime(config, row)
            path = Path(row['path'])
            if not path.is_absolute() or path.suffix.lower() != '.basalt' or path.stat().st_size != row['bytes']:
                continue
            with path.open('rb') as stream:
                if stream.read(8) != b'BASALTMF':
                    continue
            context = row['context']
            if type(context) is not int or not 1024 <= context <= 1048576:
                continue
            models.append({
                'id': row['id'], 'name': row['name'], 'local': True, 'external': True,
                'engine': 'basalt', 'basalt': row, 'license': 'Condizioni del pack Basalt originale',
                'files': [{'role': 'model', 'path': str(path), 'size': row['bytes']}],
                'size': row['bytes'], 'ram_gb': 0, 'max_refs': 4,
                'capabilities': ['chat'] + (['vision'] if row['vision'] else []),
                'description': 'Basalt CUDA gestito da H3-Chat · profilo di contesto fisso.',
            })
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return models


def traits(model):
    row = model['basalt']
    vision = bool(row['vision'])
    return {
        'ready': True, 'complete': True,
        'parameters': {'context_length': row['context'],
                       'default_max_tokens': row.get('max_tokens', row['context'] // 2)},
        'vision': {'enabled': vision, 'expected': vision, 'projector': None, 'max_refs': 4 if vision else 0,
                   'warning': '' if vision else 'Questo profilo Basalt usa testo.'},
        'thinking': {'supported': True, 'mode': 'native', 'native_xhigh': True},
        'mtp': {'supported': False, 'note': (f"MTP {row['spec']} gestito da Basalt."
                                            if row.get('drafter') == 'mtp' else
                                            f"Decodifica speculativa gestita da Basalt · finestra {row['spec']}.")},
    }


def preset(settings, model, initial=()):
    if not model or model.get('engine') != 'basalt':
        return settings
    from .llm_options import KEYS
    row = model['basalt']
    context = row['context']
    values = settings | {
        'context': context, 'max_tokens': min(settings['max_tokens'], context // 2),
        'mtp_enabled': False, 'llm_acceleration': 'standard', 'llm_steering_enabled': False,
    }
    defaults = {'temperature': .2, 'think_level': 'low', 'max_tokens': row.get('max_tokens', context // 2)}
    for key in initial:
        values[key] = defaults[key]
    values['llm_overrides'] = settings.get('llm_overrides', {}) | {
        model['id']: {key: values[key] for key in KEYS if key in values}}
    return values


def request_options(model, settings, structured):
    level = 'off' if structured else settings.get('think_level', 'off')
    return {'model': model['id'], 'reasoning_effort': {'off': 'none', 'med': 'medium'}.get(level, level)}


def start(root, session, settings, cancel, stage, lock):
    row = session.model['basalt']
    release, cuda, python, engine = runtime(load_config(root), row)
    vision = bool(row['vision'] and settings.get('vision_enabled', True))
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        session.port = sock.getsockname()[1]
    session.api_key = secrets.token_hex(24)
    env = os.environ.copy()
    env['PATH'] = os.pathsep.join((str(python.parent), str(cuda), env.get('PATH', '')))
    env['PYTHONIOENCODING'] = 'utf-8'
    session.child_env = env
    session.acceleration = 'Basalt'
    args = [python, '-B', '-m', 'serve.server', '--engine-bin', engine,
            '--model', session.files['model'], '--alias', session.model['id'],
            '--host', '127.0.0.1', '--port', session.port, '--api-key', session.api_key,
            '--gpu', '0', row.get('parallel_flag', '--parallel'), '1', '--max-context', row['context'],
            '--vision', 'dynamic' if vision else 'off', '--kv', row['kv'], '--spec', row['spec'],
            '--fit-max-tokens', '--min-free-vram-mib', row['min_vram'],
            '--vram-reserve-mib', row['vram'], '--ram-reserve-mib', row['ram']]
    if row.get('checkpoint'):
        args += ['--checkpoint-pool-mib', row['checkpoint']]
    if prompt_cache := row.get('prompt_cache', 2 if row.get('checkpoint') else 0):
        args += ['--prompt-cache', prompt_cache]
    if row.get('resident_experts'):
        args += ['--resident-experts', '--expert-cache', row.get('expert_cache', 'auto'),
                 '--prefill', row.get('prefill', 'auto')]
    for key in ('kv_resident', 'drafter', 'expert_profile', 'reasoning_budget_tokens', 'thinking_loop_tokens'):
        if key in row:
            args += ['--' + key.replace('_', '-'), row[key]]
    if stage:
        stage(f"Basalt · caricamento profilo {row['context']:,} token".replace(',', '.'))
    with lock:
        if cancel.is_set():
            raise Cancelled()
        session.start(args, cwd=release, owned_tree=True)
    deadline = time.monotonic() + 240
    url = f'http://127.0.0.1:{session.port}/health'
    request = urllib.request.Request(url, headers={'Authorization': f'Bearer {session.api_key}'})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    while time.monotonic() < deadline:
        if cancel.is_set():
            raise Cancelled()
        if not session.alive():
            raise RuntimeError(session.exit_message())
        try:
            with opener.open(request, timeout=1) as response:
                state = json.load(response)
        except (OSError, urllib.error.URLError):
            cancel.wait(.2)
            continue
        if state.get('loaded'):
            if (state.get('model'), state.get('max_context'), state.get('images')) != (
                    session.model['id'], row['context'], vision):
                raise RuntimeError('Basalt ha caricato un profilo diverso da quello richiesto.')
            session.ready = True
            session.uses += 1
            return
        if state.get('load_error'):
            raise RuntimeError('Caricamento Basalt non riuscito. Consulta il registro del lavoro.')
        cancel.wait(.2)
    raise RuntimeError('Caricamento Basalt scaduto dopo 4 minuti. Consulta il registro del lavoro.')
