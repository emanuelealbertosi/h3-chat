import {cpuMode,chatModelId} from './execution-mode.js';
import {escape as esc} from './render.js';
import {modelLabel,modelIdentityHtml} from './model-identity.js';
import {acceleratedPreset,acceleratorAvailable} from './llm-acceleration.js';
let selected=null;
export const selectLlmPreferencesModel=id=>{selected=id;};
export function llmOptions(state){
 const options=state?.llm_options;
 if(!Array.isArray(options?.keys)||!options.keys.includes('llm_acceleration')||!options.defaults||!options.max_context)throw Error('È ancora attivo un motore precedente all’aggiornamento. Termina i lavori, poi esegui Ferma-H3-Chat.bat e Avvia-H3-Chat.bat; le impostazioni salvate restano disponibili.');
 return options;
}
const pick=(draft,state)=>Object.fromEntries(llmOptions(state).keys.map(k=>[k,draft[k]]));
function basaltPreset(values,model,saved={}){
 if(model?.engine!=='basalt')return values;
 const {context_length:context,default_max_tokens:limit}=model.parameters;
 return {...values,context,max_tokens:Math.min(saved.max_tokens??limit,Math.floor(context/2)),
  temperature:saved.temperature??.2,think_level:saved.think_level??'low',mtp_enabled:false,llm_acceleration:'standard',llm_steering_enabled:false};
}
export function syncLlmDraft(draft,state,next=draft.chat_model){
 draft.llm_overrides??={};const previous=draft.chat_model;
 if(previous)draft.llm_overrides[previous]=pick(draft,state);
 if(next!==previous){draft.chat_model=next;const saved=draft.llm_overrides[next]||{};
  Object.assign(draft,basaltPreset({...llmOptions(state).defaults[draft.profile],...saved},state.models.find(m=>m.id===next),saved));}
}
export function renderLlmPreferences(container,draft,state,onChange){
 const models=state.models.filter(m=>m.capabilities.includes('chat'));
 if(!selected||!models.some(m=>m.id===selected))selected=draft.chat_model||models[0]?.id;
 const model=models.find(m=>m.id===selected);
 if(!model){container.innerHTML='<h3>Parametri dei modelli chat</h3><p>Collega o scarica un LLM dal Catalogo modelli.</p>';return;}
 const active=chatModelId({...state,settings:draft});
 const basalt=model.engine==='basalt';
 const saved=selected===draft.chat_model?pick(draft,state):draft.llm_overrides?.[selected]||{};
 const values=basaltPreset({...llmOptions(state).defaults[draft.profile],...saved},model,saved);
 const num=(key,label,min,max,step=1)=>`<label class="field"><span>${label}</span><input data-setting="${key}" data-llm-setting="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${values[key]}"></label>`;
 container.innerHTML=`<h3>Parametri dei modelli chat</h3><label class="field"><span>Modello da configurare</span><select id="llm-settings-model">${models.map(m=>`<option value="${esc(m.id)}" ${m.id===selected?'selected':''}>${esc(modelLabel(m))}</option>`).join('')}</select><small>${selected===active?'È il modello selezionato per chat e Assistant.':'Stai modificando il suo preset; usa il pulsante sotto per selezionarlo anche nella chat.'} Salva le impostazioni per applicare la scelta.</small></label><button type="button" id="llm-use-chat" class="btn" ${model.ready===false?'disabled':''}>Usa questo modello in chat e Assistant</button>${modelIdentityHtml(model)}<div class="settings-grid">${num('context','Contesto LLM · token totali',1024,llmOptions(state).max_context)}${num('max_tokens','Max token di risposta',64,llmOptions(state).max_output_tokens||100000)}${num('temperature','Temperatura',0,2,.1)}${num('gpu_layers','Layer su GPU',0,999)}<label class="field"><span>Thinking del modello</span><select data-setting="think_level" data-llm-setting="think_level">${['off','low','med','high','xhigh'].map(v=>`<option value="${v}" ${v===values.think_level?'selected':''}>${v}</option>`).join('')}</select></label></div><p id="context-model-note" class="small-note" aria-live="polite"></p><p>Il contesto comprende istruzioni, cronologia, immagini e risposta. Max token di risposta comprende testo e thinking: da 64 a 100.000, al massimo metà del contesto. Con un provider API il massimo effettivo dipende dal modello e dal servizio.</p><div class="mtp-settings"><label class="mtp-toggle"><input type="checkbox" data-setting="mtp_enabled" data-llm-setting="mtp_enabled" ${values.mtp_enabled?'checked':''}> MTP per questo modello</label>${num('mtp_draft_tokens','Token da anticipare',1,8)}<p id="mtp-model-note" class="small-note"></p></div><h3>Assistant con questo LLM</h3><div class="settings-grid">${num('prompt_max_tokens','Max token istruzioni immagini',256,8192)}${num('music_prompt_max_tokens','Max token stile e testo musica',256,8192)}${num('video_prompt_max_tokens','Max token istruzioni video',256,llmOptions(state).max_output_tokens||100000)}</div><p class="small-note">Sono limiti di output per Assistant; il contesto totale è quello sopra. Video: fino a 100.000 token configurabili, al massimo metà del contesto per ogni risposta. Con un provider API vale anche il limite del servizio. Le impostazioni vengono recuperate automaticamente quando selezioni questo LLM.</p><button type="button" id="llm-reset" class="text-button">Ripristina preset iniziale</button>`;
 container.querySelector('.settings-grid').insertAdjacentHTML('beforeend',num('llm_timeout','Tempo massimo per risposta LLM · secondi (anche scaletta e contenuti slide)',60,14400));
 container.querySelector('.settings-grid').insertAdjacentHTML('beforeend',num('vision_max_refs','Immagini Vision per richiesta',1,12));
 container.querySelector('.settings-grid').insertAdjacentHTML('afterend','<p class="small-note">Vision: 4 immagini come valore iniziale, da 1 a 12 per LLM. Più immagini richiedono più contesto, memoria e tempo. Per i provider API vale anche il limite del servizio.</p>');
 const acceleration=acceleratorAvailable(model,draft);
 container.querySelector('.settings-grid').insertAdjacentHTML('afterend',`<div class="mtp-settings"><label class="field"><span>Motore per questo modello</span><select data-setting="llm_acceleration" data-llm-setting="llm_acceleration"><option value="standard" ${values.llm_acceleration==='standard'?'selected':''}>Standard</option><option value="qwen27" ${values.llm_acceleration==='qwen27'?'selected':''} ${acceleration?'':'disabled'}>${esc(model.acceleration?.label||'Qwen27B ottimizzato')}</option></select></label><p class="small-note">${esc(model.acceleration?.note||'Motore standard.')} Il processo resta nella gestione memoria della catena: A richiesta lo chiude prima del modello successivo.</p>${model.acceleration?.supported?`<button type="button" id="llm-accelerated-preset" class="text-button" ${acceleration?'':'disabled'}>Applica 128K + MTP${Number(model.acceleration.draft_tokens)||2} · Vision CPU</button><p class="small-note">Richiede runtime installato, CUDA RTX 50 e GPU libera. Standard resta disponibile. Nessuna promessa di velocità costante a contesto pieno.</p>`:''}</div>`);
 const context=container.querySelector('[data-llm-setting="context"]'),list=document.createElement('datalist');list.id='context-presets';
 if(llmOptions(state).keys.includes('llm_steering_enabled')){
  const supported=!model.api&&model.identity?.architecture==='qwen35'&&model.parameters?.embedding===5120&&[64,65].includes(model.parameters?.layers);
  container.querySelector('#llm-reset').insertAdjacentHTML('beforebegin',`<fieldset class="mtp-settings" data-steering><legend>Steering · sperimentale</legend>
   <label class="mtp-toggle"><input type="checkbox" data-setting="llm_steering_enabled" data-llm-setting="llm_steering_enabled" ${values.llm_steering_enabled?'checked':''} ${supported?'':'disabled'}> Abilita steering locale</label>
   <label class="field"><span>Tipo di steering</span><select data-setting="llm_steering_mode" data-llm-setting="llm_steering_mode"><option value="additive" ${(values.llm_steering_mode||'additive')==='additive'?'selected':''}>Control vector additivo</option><option value="glp_lora" ${values.llm_steering_mode==='glp_lora'?'selected':''}>LoRA GLP-49 · rango 1</option></select></label>
   <label class="field"><span>File vettore o adapter GGUF · percorso completo</span><input type="text" data-setting="llm_steering_file" data-llm-setting="llm_steering_file" maxlength="1000" value="${esc(values.llm_steering_file||'')}" placeholder="Percorso del file compatibile"></label>
   <div class="settings-grid">${num('llm_steering_strength','Intensità · LoRA GLP: fissa a 1',-10,10,.01)}${num('llm_steering_layer_start','Primo layer',1,63)}${num('llm_steering_layer_end','Ultimo layer · 0 = automatico (63)',0,63)}</div>
   <p class="small-note">${model.api?'Un provider API non espone le attivazioni del modello.':supported?'Per Qwen 27B qwen35. La forma del file è controllata prima del caricamento; verifica la qualità sul tuo checkpoint.':'Disponibile per Qwen 27B qwen35 con 5120 dimensioni e 64 layer principali.'} Il formato LoRA richiede un adapter GGUF convertito di rango 1 e alpha 1: non selezionare un GGUF GLP projectivo. La scala GLP resta 1; per ridurre la copertura scegli i layer. Layer zero e MTP sono esclusi. ISTA IQ3_S è stato provato con Standard e MTP2 su controlli brevi di italiano, JSON e RAG; non è una garanzia generale di qualità. Nessun download automatico. Disattivando l’opzione si torna al modello di base.</p></fieldset>`);
 }
 for(const v of [4096,8192,16384,32768,65536,131072,262144,524288,1048576]){const option=document.createElement('option');option.value=v;option.label=(v/1024)+'k';list.append(option);}context.after(list);context.setAttribute('list',list.id);context.setAttribute('aria-describedby','context-model-note');
 const details=()=>{
  const note=container.querySelector('#context-model-note'),declared=model.parameters?.context_length,exceeds=declared&&values.context>declared;
  note.textContent=model.api?'Modello via API: questo valore aiuta a dimensionare gli estratti documenti e web. Il contesto effettivo dipende dal servizio; non viene allocata KV cache sul PC.':declared?modelLabel(model)+' dichiara '+Number(declared).toLocaleString('it-IT')+' token nel GGUF. '+(exceeds?'Il valore scelto supera il contesto dichiarato: compatibilità ed efficacia dell’estensione non sono garantite.':'64k corrispondono a 65.536 token.'):'Contesto massimo non rilevato: verifica le specifiche del modello. Puoi inserire il valore manualmente; 64k corrispondono a 65.536 token.';
  if(basalt)note.textContent='Contesto del profilo Basalt · '+Number(declared).toLocaleString('it-IT')+' token.';
  container.querySelector('[data-llm-setting="context"]').readOnly=basalt;
  container.querySelector('[data-llm-setting="gpu_layers"]').disabled=!!model.api||basalt;
  note.classList.toggle('vision-warning',!!exceeds);
  const mtp=model.mtp;container.querySelector('[data-llm-setting="mtp_enabled"]').disabled=!mtp?.supported;
  container.querySelector('[data-llm-setting="mtp_draft_tokens"]').disabled=!mtp?.supported||!values.mtp_enabled;
  container.querySelector('#mtp-model-note').textContent=mtp?.note||'MTP non supportato o non ancora rilevato.';
  container.querySelector('[data-llm-setting="think_level"]').disabled=!model.thinking?.supported;
  const steering=container.querySelector('[data-steering]');
  if(steering){const toggle=steering.querySelector('[data-llm-setting="llm_steering_enabled"]');for(const input of steering.querySelectorAll('input:not([type="checkbox"]),select'))input.disabled=toggle.disabled||!values.llm_steering_enabled;steering.querySelector('[data-llm-setting="llm_steering_strength"]').readOnly=values.llm_steering_mode==='glp_lora';}
  let apiNote=container.querySelector('[data-api-thinking-note]');if(model.api&&!apiNote){apiNote=document.createElement('p');apiNote.dataset.apiThinkingNote='';apiNote.className='small-note';apiNote.textContent=model.thinking?.note||'';container.querySelector('#context-model-note').after(apiNote);}
 };
 const persist=()=>{draft.llm_overrides??={};draft.llm_overrides[selected]={...values};if(selected===draft.chat_model)Object.assign(draft,values);details();onChange?.();};
 const acceleratedButton=container.querySelector('#llm-accelerated-preset');
 if(acceleratedButton)acceleratedButton.onclick=()=>{Object.assign(values,acceleratedPreset(values,model));draft.vision_device='cpu';persist();renderLlmPreferences(container,draft,state,onChange);};
 for(const input of container.querySelectorAll('[data-llm-setting]'))input.oninput=()=>{values[input.dataset.llmSetting]=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;if(input.dataset.llmSetting==='llm_steering_mode'&&input.value==='glp_lora'){values.llm_steering_strength=1;container.querySelector('[data-llm-setting="llm_steering_strength"]').value=1;}persist();};
 container.querySelector('#llm-use-chat').onclick=()=>{syncLlmDraft(draft,state,selected);if(cpuMode(state))draft.cpu_chat_model=selected;onChange?.();renderLlmPreferences(container,draft,state,onChange);};
 container.querySelector('#llm-settings-model').onchange=e=>{selected=e.target.value;renderLlmPreferences(container,draft,state,onChange);};
 container.querySelector('#llm-reset').onclick=()=>{Object.assign(values,basaltPreset(llmOptions(state).defaults[draft.profile],model));persist();renderLlmPreferences(container,draft,state,onChange);};
 details();
}
