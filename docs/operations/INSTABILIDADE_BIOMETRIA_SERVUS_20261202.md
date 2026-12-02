# Servus: espera após biometria e oscilação pública — 02/12/2026

Relato: no Wi-Fi do hospital, a digital é solicitada e aceita, mas a aplicação permanece carregando sem mensagem. Investigação iniciada por volta de 10h03 de Brasília.

## Evidências do servidor

- Backend local respondeu HTTP 200 em 25 ms; carga 0,38, 2,6 GiB de memória disponível, raiz com 17 GiB livres e fileserver com 39 GiB livres. Banco com 20 conexões e uma consulta em execução; sem saturação observada.
- No histórico, atraso máximo do event loop de 354,2 ms e carga por CPU de 123% às 10h01min13s, normalizados às 10h01min43s. O evento é atraso interno do Node e não uma medida do tempo de acesso pelo telefone. Não demonstra bloqueio de minutos.
- Túnel Cloudflare ativo com quatro conexões. Journal registra conexões canceladas às 10h00min58s e 10h01min20s e eventos anteriores `http2: stream closed`.
- Teste público sem credenciais: 4 de 6 respostas de validação de refresh entregaram o JSON esperado em aproximadamente 0,11–0,14 s; 2 receberam cabeçalhos HTTP 400, mas nenhum byte do corpo até timeout de 8 s. HTTP 400 é esperado no pedido sem refreshToken; o defeito observado é a transferência incompleta do corpo. Login público respondeu em 175 ms. Não houve envio de tokens de sessão ao endereço público.
- Sessão Servus do operador no banco continuava válida; última renovação observada às 12h29 UTC (09h29 de Brasília). Não foi revogada nem rotacionada durante os testes.

A falha intermitente no transporte público foi reproduzida, mas não foi isolada entre Wi-Fi/saída, trecho Cloudflare e túnel. Os contadores acumulados do túnel não foram tratados como erros exclusivos desses cinco minutos.

## Intervenção e correção do app

A tentativa autorizada de `sudo -n systemctl restart cloudflared` não executou porque o sudo do servidor atual exige senha. Foi fornecido ao operador o comando `sudo systemctl restart cloudflared` para reconexão controlada. Não houve reinício automático de aplicação, banco ou túnel, nem mudança de configuração de rede.

Defeitos do cliente: a tela biométrica não usava catch/finally; falhas não eram mostradas e podiam deixar o estado busy preso. O refresh descartava a sessão inclusive em falhas transitórias. A espera pelo handler de refresh não tinha limite próprio.

Correção em cópia isolada do repositório Servus: renovação com limite de 15 s; validação pós-digital com limite total de 45 s; tela encerra busy em finally e mostra a mensagem de falha/repetição. Erros de rede/timeout/servidor preservam a sessão; somente rejeição 401/403 encerra autenticação. Gerações de tentativa impedem resposta antiga de autenticar depois do cancelamento; promessas expiradas não bloqueiam novas tentativas.

## Validação e publicação

`test-biometric-unlock.cjs`: cobre limite de espera, preservação da sessão em falha de rede, limpeza em autenticação inválida e saída do indicador de carregamento com mensagem. Testes anteriores de histórico e fotos aprovados. Verificação de tipos aprovada; teste adicional confirmou descarte de resposta tardia após timeout sem desbloquear a tela. Publicação OTA Android production concluída para runtime 1.5.0: grupo `f825e374-d3fd-4c7f-a788-81e13ea9d404`, atualização `01a236e4-e8e4-7382-aada-fa3aa9b08518`, commit `ad51056`. Dashboard: https://expo.dev/accounts/sdx-joao/projects/sdx-mobile/updates/f825e374-d3fd-4c7f-a788-81e13ea9d404. Não houve teste físico automatizado no telefone; aplicação da OTA depende de reabrir o app/aceitar a atualização disponível. O problema do caminho público permanece sob investigação e não é declarado resolvido pela mudança do app.


Verificação posterior: túnel permaneceu ativo com PID 797 e início em 10/11/2026, portanto não houve reconexão confirmada. Backend continuou HTTP 200 em 35 ms. Servidor novo 10.32.20.234 não respondeu ao SSH (timeout), nem ao teste ICMP a partir do servidor atual; não foi possível verificar a replicação ou copiar este relatório à reserva. Falha de ICMP isolada não prova desligamento, mas o SSH indisponível impede a verificação operacional. Requer conferência do servidor físico/rede.
