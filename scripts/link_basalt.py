"""Link an existing Basalt runtime and model pack to H3-Chat on Windows."""
import argparse
import json
import os
from pathlib import Path
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from h3chat.basalt_runtime import load_config, runtime


def link(root, args):
    pack = args.pack.resolve(strict=True)
    if pack.suffix.lower() != '.basalt' or not pack.is_file():
        raise ValueError('Scegli un file .basalt esistente.')
    with pack.open('rb') as stream:
        if stream.read(8) != b'BASALTMF':
            raise ValueError('Il file non è un pack Basalt valido.')
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,99}', args.id):
        raise ValueError('Usa un ID con lettere minuscole, numeri e trattini.')
    if not args.name.strip() or len(args.name) > 140:
        raise ValueError('Inserisci un nome di massimo 140 caratteri.')
    if not 1024 <= args.context <= 1048576:
        raise ValueError('Contesto Basalt: da 1024 a 1048576 token.')
    limit = args.context // 2 if args.max_tokens is None else args.max_tokens
    if not 64 <= limit <= args.context // 2:
        raise ValueError('La risposta deve avere almeno 64 token e al massimo metà del contesto.')
    if not 0 <= args.spec <= 8 or not 0 <= args.kv_resident <= args.context:
        raise ValueError('Finestra speculativa o cache residente fuori intervallo.')
    if min(args.min_vram, args.vram_reserve, args.ram_reserve) < 0:
        raise ValueError('Le riserve di memoria devono essere positive o zero.')

    release = args.release.resolve()
    row = {
        'id': args.id, 'name': args.name.strip(), 'path': str(pack), 'bytes': pack.stat().st_size,
        'context': args.context, 'max_tokens': limit, 'vision': args.vision,
        'kv': args.kv, 'spec': args.spec, 'min_vram': args.min_vram, 'vram': args.vram_reserve,
        'ram': args.ram_reserve, 'parallel_flag': '--max-running', 'prompt_cache': 2,
        'runtime': {'release': str(release), 'cuda': str(args.cuda.resolve())},
    }
    if args.python:
        row['runtime']['python'] = str(args.python.resolve())
    if args.drafter:
        row['drafter'] = args.drafter
    if args.kv_resident:
        row['kv_resident'] = args.kv_resident
    if args.expert_cache is not None:
        row.update(resident_experts=True, expert_cache=args.expert_cache, prefill=args.prefill)

    path = root / 'runtime/basalt/links.json'
    try:
        config = load_config(root)
    except FileNotFoundError:
        config = {'models': []}
    runtime(config, row)
    config['models'] = [other for other in config.get('models', []) if other['id'] != row['id']] + [row]
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as file:
        json.dump(config, file, ensure_ascii=False, indent=2)
        file.write('\n')
        temporary = Path(file.name)
    try:
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
    return row


def parser():
    command = argparse.ArgumentParser(description=__doc__)
    command.add_argument('--id', required=True)
    command.add_argument('--name', required=True)
    command.add_argument('--pack', type=Path, required=True)
    command.add_argument('--release', type=Path, required=True, help='Basalt directory containing bin and serve (0.7.2 or newer)')
    command.add_argument('--cuda', type=Path, required=True, help='Directory containing cudart64_13.dll')
    command.add_argument('--python', type=Path, help='Basalt Python executable, default: <release>/.venv/Scripts/python.exe')
    command.add_argument('--context', type=int, default=131072)
    command.add_argument('--max-tokens', type=int)
    command.add_argument('--kv', default='fp16', choices=('fp16','fp8','int8','nvfp4','q4_0','k8v4','k8v5'))
    command.add_argument('--spec', type=int, default=0)
    command.add_argument('--drafter', choices=('mtp','dmtp','dspark','dflash2'))
    command.add_argument('--kv-resident', type=int, default=0)
    command.add_argument('--expert-cache', help='Enable resident experts with this cache size in MiB or auto')
    command.add_argument('--prefill', default='auto')
    command.add_argument('--min-vram', type=int, default=0)
    command.add_argument('--vram-reserve', type=int, default=1100)
    command.add_argument('--ram-reserve', type=int, default=4096)
    command.add_argument('--vision', action='store_true')
    return command


if __name__ == '__main__':
    command = parser()
    args = command.parse_args()
    if os.name != 'nt':
        command.error('H3-Chat integra Basalt su Windows con NVIDIA CUDA.')
    try:
        result = link(ROOT, args)
    except (OSError, ValueError, KeyError) as error:
        command.error(str(error))
    print(f"{result['name']} collegato. Aggiorna il catalogo H3-Chat.")
