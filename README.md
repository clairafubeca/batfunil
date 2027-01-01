# ⚡ FunilZap 2.4.0

Funis de **mensagens, imagens e áudios** para o WhatsApp Web, com envio em um clique na conversa aberta.

## Instalar (1 minuto)
1. Extraia o `.zip` (botão direito → Extrair tudo). Abra a pasta extraída: **você deve ver o arquivo `manifest.json` logo dentro dela**. É essa pasta que você seleciona no passo 3.
2. Abra `chrome://extensions` e ligue **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta `zapfunil`.
4. Abra (ou recarregue) o `web.whatsapp.com`. O painel aparece sozinho na primeira vez; depois, use o botão ⚡ na borda direita ou o ícone da extensão.

## Como usar
1. **Monte o funil:** toque em *Funil 1* (ou *Montar*) → *Adicionar etapa* → Mensagem, Imagem, **Vídeo** ou Áudio (vídeo: MP4/H.264 é o mais compatível; até 32 MB). Arraste ⋮⋮ para reordenar. Ajuste o **tempo de espera** entre etapas.
2. **Teste:** *Testar comigo* manda o funil para a sua própria conversa. Confira o áudio antes de usar com clientes.
3. **Envie:** abra a conversa do contato e toque em **Enviar** (ou use `Alt+1`, `Alt+2`, `Alt+3`…).

Você pode trocar de conversa e disparar outro funil enquanto o primeiro ainda está rodando: cada envio tem seu cartão de progresso, com **Parar**.

### Esperar a resposta do cliente
Entre duas etapas, escolha quando a próxima sai: **Seguir pelo tempo**, **Só se responder qualquer coisa** ou **Só se responder algo específico** (palavras separadas por vírgula; ignora maiúsculas e acentos).
- **Se ele não responder:** monte quantos follow-ups quiser para aquela etapa (mensagem, imagem, vídeo ou áudio), cada um com o seu tempo em minutos, horas ou dias. O tempo conta da mensagem anterior. Funis antigos continuam com o “?” após 5 minutos, agora editável.
- Param assim que o lead responde. Os de 1 hora ou mais só saem no horário definido em *Follow-ups → Etapas*. Depois do último, espera mais 48 h e encerra.
- Depois da resposta, ainda conta o tempo de “Aguardar”. O funil inteiro sobrevive a um F5 ou a uma queda de luz: ao voltar, a extensão confere na conversa até onde ele foi e continua dali.
- *Testar comigo* não espera a resposta.

### Variáveis nos textos e legendas
| Variável | Resultado |
|---|---|
| `{nome}` | Primeiro nome do contato (vazio se o contato só tem número ou é grupo; a pontuação é ajustada) |
| `{saudacao}` | Bom dia / Boa tarde / Boa noite, conforme o horário |
| `{conjuge}` | Primeiro nome do marido/esposa, lido nas mensagens do lead (nome, data de nascimento e nome do cônjuge). Confira ou corrija na tela *Follow-up* da conversa |

`{chave|texto}` usa o texto quando não há nome. Ex.: `{conjuge|essa pessoa}`.

### Áudios
- Aceita MP3, M4A, WAV, OGG etc. ou **grave direto** no painel.
- A extensão converte para **OGG/Opus mono**, o formato nativo das mensagens de voz, e envia como **mensagem de voz** (com ondinha), tocando também no iPhone.
- Com *Simular digitação e gravação* ligado, o contato vê “digitando…” e “gravando áudio…” pelo tempo do áudio.

## Programar follow-up para um lead (novo)
Com a conversa aberta, toque no relógio na borda direita (o número mostra quantos estão programados). No painel do celular, é o relógio no topo da conversa.
- Escolha data e hora e monte as mensagens: texto, imagem, vídeo, áudio e chaves, em sequência.
- *Cancelar se ele responder antes* vem ligado. Resposta “parar” cancela sempre.
- Sai na hora escolhida, mesmo de madrugada. Se o PC ficar mais de 12 h desligado depois da hora, não envia e avisa.
- Pelo celular, arquivos de até 16 MB; o PC precisa ligar em até 3 dias para recebê-los.

## Disparos automáticos: Entrega, Upsell… (novo)
Com a conversa aberta, toque no calendário na borda direita e escolha o disparo: ele fica programado para aquele lead, na data do fluxo. No painel do celular, é o calendário ao lado do campo de mensagem.
- **Montar:** na tela inicial, em *Disparos automáticos*, abra *Entrega* ou *Upsell* (vêm vazios) e monte as etapas como num funil: texto, imagem, vídeo, áudio e espera por resposta. Em *Quando enviar*, escolha a regra: minutos, horas ou dias depois do toque, dia da semana ou data específica, com horário. *Novo disparo* cria outros.
- **Dia e hora só para um lead:** na lista do calendário, toque em *Escolher* (ou *Mudar*, se já estiver programado). No celular dá também para *Enviar agora*.
- **Mudar a data ou cancelar depois:** toque no relógio da conversa.
- O que já foi programado é uma cópia: editar o fluxo depois não muda os envios marcados.
- Resposta do lead antes da data não cancela, a menos que você ligue *Cancelar se ele responder antes*. “Parar” cancela sempre.

## Follow-ups (novo)
Na tela inicial, toque em *Follow-ups*. Nada vem pronto: você cria as etapas e escreve as mensagens.
1. **Etapas:** dê nome e cor, adicione mensagens e o tempo de cada uma (minutos, horas ou dias). O conteúdo pode ser um texto ou um funil seu.
2. **Leads:** abra a conversa, escolha a etapa e toque em *Adicionar*. No lead dá para trocar de etapa, mudar a data, anotar, pausar, enviar agora ou marcar *Não contactar*.
3. **Manual ou automático:** por padrão o lead aparece como *para enviar* e você toca em *Enviar*. Com *Enviar sozinho* ligado, sai no horário escolhido, no máximo 1 por minuto.
- O tempo conta da última mensagem mandada ao lead. Se ele responder, a sequência para; se responder só “parar”, “pare”, “sair” ou “stop”, vira *Não contactar*.
- Lead em follow-up não recebe gatilho nem remarketing automático.
- Precisa do WhatsApp Web aberto. No backup, os leads voltam pausados.

## Gatilhos automáticos (novo)
*Ajustes → Gatilhos automáticos*: ligue **Responder automaticamente**, crie regras (palavras-chave separadas por vírgula → funil) e ajuste as proteções.
- Ignora maiúsculas, acentos e pontuação; vale a primeira regra que combinar.
- Mensagens em sequência são juntadas: avalia 4 s depois da última (1 disparo por rajada).
- Proteções: atraso aleatório, não repetir para o mesmo contato por X minutos, limite diário, grupos ignorados, mensagens antigas (histórico) e as suas próprias são ignoradas.
- **Qualquer mensagem do lead:** em cada regra há uma chave para disparar ao receber qualquer mensagem (texto, áudio, imagem…). Palavras-chave têm prioridade; o curinga só vale se nenhuma combinar, e o tempo de espera por contato evita repetição.
- Exige o WA-JS ativo e o WhatsApp Web aberto no computador.

## Controle pelo celular (novo)
*Ajustes → Controle pelo celular*. Precisa publicar o projeto `funilzap-celular` (veja o README dele). Mostra no celular o que chega, o que os gatilhos fizeram, liga/desliga os gatilhos e dispara os funis.

## Ajustes
Simulação de presença, variação de intervalos, confirmação antes de enviar, atalhos, **diagnóstico** e **backup** (exportar/importar funis com os arquivos).

## Se algo falhar
Antes de tudo: **desative ou remova a versão antiga (MVP)** e qualquer outra extensão de WhatsApp (ZapVoice etc.) enquanto testa. Várias ferramentas injetam a mesma biblioteca (`WPP`) e uma atrapalha a outra. Depois recarregue a extensão em `chrome://extensions` e dê **Ctrl+F5** no WhatsApp Web.

- **Faixa amarela “Modo compatibilidade”:** o WA-JS não está ativo. O envio continua pela conversa aberta simulando cliques, mas o áudio pode falhar. Toque na faixa para ver o diagnóstico.
- **Como o áudio é enviado (nesta ordem):** (1) WA-JS, como mensagem de voz; (2) gravação simulada pelo microfone do WhatsApp; (3) se o *Ajuste* estiver ligado, como **arquivo de áudio** (não é mensagem de voz, mas chega). O erro do funil lista o motivo de cada tentativa.
- ***Ajustes → Diagnóstico*:** mostra se o WA-JS carregou/ficou pronto, a versão do WhatsApp, o último erro e as tentativas. **Copiar diagnóstico** gera um texto (inclui um “mapa” dos botões do rodapé do WhatsApp) para pedir suporte.
- **Atualizar a biblioteca** (quando o WhatsApp mudar):
  - Windows: `powershell -ExecutionPolicy Bypass -File scripts\update-wajs.ps1`
  - Mac/Linux: `bash scripts/update-wajs.sh`
  - Depois recarregue a extensão e dê Ctrl+F5 no WhatsApp Web.
- **“Tempo esgotado… confira na conversa”:** o envio pode ter saído sem confirmação. A extensão *não* repete sozinha para não duplicar; veja a conversa antes de tentar de novo.
- Para gravar pelo microfone no painel, permita o microfone para `web.whatsapp.com`.

## Boas práticas (evite bloqueios)
Automatizar o WhatsApp pode contrariar os termos do serviço. Use apenas com contatos que esperam sua mensagem, mantenha a simulação de presença ligada, intervalos de pelo menos 2–3 s e evite disparar o mesmo funil para muitas pessoas em sequência.

## Privacidade
Tudo fica no seu navegador (`chrome.storage.local`). Nada é enviado a servidores da extensão.

## Estrutura
- `lib/wppconnect-wa.js`: [WA-JS](https://github.com/wppconnect-team/wa-js) (Apache-2.0), usado para enviar mensagens, imagens e voz.
- `src/mic-hook.js`: gancho do microfone (cedo, antes do WhatsApp) para o modo compatibilidade.
- `src/remote.js`: sincronização com o app do celular.
- `src/bridge-msgs.js` + `src/triggers.js`: gatilhos automáticos.
- `src/bridge.js`: ponte no contexto da página que fala com o WA-JS.
- `src/vars.js`: lê e guarda o nome do cônjuge. `src/plans.js`: follow-ups programados por lead.
- `src/runner.js`: executor dos funis (variáveis, presença, tentativas, fallback, tarefas paralelas).
- `src/media.js` + `src/ogg.js`: conversão de áudio para OGG/Opus, gravação e imagens.
- `src/engine-dom.js`: motor de compatibilidade (simula cliques) para quando o WA-JS não está disponível.
- `src/ui.js` + `src/styles.js`: interface.
