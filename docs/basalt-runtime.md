# Basalt in H3-Chat

Su Windows con una GPU NVIDIA compatibile, H3-Chat può avviare Basalt per la
chat e l'Assistant. Il motore usa un worker privato su loopback con una porta
temporanea. I pesi vengono letti dalla loro posizione originale.

## Installazione

1. Installa [Basalt 0.7.2 o successivo](https://github.com/jesdga95/basalt/releases)
   e segui le istruzioni della sua release per preparare Python e CUDA 13.
2. Scegli un pack .basalt e lancia il collegamento dalla cartella H3-Chat. I percorsi
   sono esempi da sostituire con quelli della propria installazione.

       runtime\python\python.exe -X utf8 scripts\link_basalt.py --id qwen4-basalt --name "Qwen4 · Basalt" --release "D:\Basalt" --cuda "D:\CUDA13\bin" --pack "D:\Modelli\Qwen4.basalt" --context 131072 --kv int8

3. In H3-Chat apri il Catalogo e usa **Aggiorna modelli e percorsi**. Scegli
   il modello nel selettore della chat oppure in **Parametri dei modelli chat**.

Usa --help per impostare cache KV, MTP e Vision in base al pack e alla memoria.
Per un pack compatibile e una macchina dimensionata per il profilo da 1M, i valori
sono --context 1048576 --max-tokens 184000 --kv int8 --drafter mtp --spec 8.
Thinking parte da Low. Il contesto è fissato dal profilo e il limite di risposta
è modificabile nelle preferenze del modello. Basalt gestisce direttamente MTP.

Il collegamento si salva nel file locale runtime/basalt/links.json. Per aggiornare
un profilo esegui il comando con lo stesso ID. Il runtime, i pesi e questo file
locale sono separati dal pacchetto di H3-Chat. Un'altra istanza Basalt sulla
stessa GPU va considerata nel bilancio di memoria.

H3 riusa il modello dopo la risposta e lo rilascia quando un altro motore ne
richiede la memoria o quando usi **Libera memoria**. Il RAG su GPU conserva il
modello quando la stima di memoria degli embedding consente la coesistenza.
