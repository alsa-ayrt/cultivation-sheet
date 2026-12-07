# Mundo de Cultivo — extensão Owlbear Rodeo

Extensão inicial de fichas para o RPG Mundo de Cultivo.

## O que esta versão já faz
- Abre como popover dentro de uma sala do Owlbear Rodeo.
- Identifica se a pessoa é Mestre ou Jogador.
- Jogador cria e edita a própria ficha.
- Mestre vê as fichas registradas na sala.
- Campos de identificação, atributos, recursos, cultivo, proficiências, 1001 Artes, XP, características e anotações.
- Calcula o XP da sessão a partir do checklist e do ajuste adicional.
- Inclui o catálogo de características e os requisitos de XP transcritos da planilha enviada.

## Limitação importante de privacidade
Por padrão, as fichas ficam nos metadados da sala e são sincronizadas com os participantes conectados. Se conectar o Google Sheets, as fichas ficam na planilha e a extensão usa um código de sala público para sincronizar sem login dos jogadores. Nos dois modos, a interface esconde as fichas dos outros jogadores, mas isso **não é isolamento de segurança**: usuários com acesso técnico à sala ou ao código poderão ler ou alterar os dados. Não use esta versão para informações que precisem de confidencialidade real.

## Regras não automatizadas
O avanço do Reino Embrionário até o sexto chakra aplica os custos de XP e os ganhos numéricos descritos no livro de regras. Os demais reinos e efeitos derivados continuam editáveis/consultivos quando não há fórmula definida na planilha ou no livro. A ficha também mantém PV máximo editável, pois a regra de bônus por atributos/características precisa ser confirmada e conciliada com a planilha.

## Como executar localmente
Requer Node.js 20+.

```bash
npm install
npm run dev
```

Adicione a extensão ao perfil do Owlbear Rodeo apontando para o endereço público do `manifest.json`. Para testar localmente, use o endereço informado pelo Vite e configure o manifesto para apontar para ele.

## Como publicar
1. Execute `npm install` e `npm run build`.
2. Hospede o conteúdo de `dist/` em um host estático HTTPS.
3. Ajuste `manifest.json` para apontar ao `index.html` publicado.
4. Adicione a URL pública do `manifest.json` em Add Extension no Owlbear Rodeo.
5. Habilite a extensão na sala.

## Testar armazenamento no Google Sheets

1. Use a planilha do link que você enviou; o ID dela já está configurado no script.
2. Abra **Extensões → Apps Script** na planilha e substitua o conteúdo do editor pelo arquivo [`google-apps-script/Code.gs`](google-apps-script/Code.gs). O ID da sua planilha já está preenchido em `SPREADSHEET_ID`; confira e salve.
3. No Apps Script, escolha **Implantar → Nova implantação → App da Web**. Configure para executar como você e permitir acesso a qualquer pessoa, inclusive anônima. Autorize o acesso à planilha e implante.
4. Copie a URL terminada em `/exec`. Na extensão do Owlbear, como mestre, abra **Ficha mestra → Conectar Google Sheets** e cole a URL.

O mestre autoriza a planilha ao implantar o Apps Script; os jogadores não precisam entrar em uma conta Google. A extensão guarda um código UUID pequeno nos metadados do Owlbear e usa esse código para sincronizar as fichas na planilha. Qualquer pessoa que consiga esse código poderá ler e alterar os dados da sala. O endpoint público é adequado para teste de jogo simples, mas não deve guardar dados privados.

Ao conectar pela primeira vez, os dados atuais do Owlbear são copiados para a planilha. Depois, a extensão mantém os metadados da sala vazios e sincroniza alterações manualmente pelo botão **Salvar mudanças**; os outros clientes recebem as alterações em até cinco segundos. O Apps Script grava cada ficha em uma linha própria, além de uma linha para o catálogo compartilhado. Fichas independentes também recebem linhas próprias. A primeira leitura com a versão 2 do script converte automaticamente as linhas do formato antigo, preservando o código da sala e os dados. Para ativar a versão nova, atualize o arquivo `google-apps-script/Code.gs` no editor do Apps Script e publique uma nova versão do app da Web. O Apps Script aceita até 45 mil caracteres por ficha ou catálogo. Na aba **Ficha mestra**, o mestre pode usar **Limpar dados e metadados** para apagar todos os registros desta extensão na sala, a configuração do endpoint e as linhas correspondentes da planilha.

A aba de registro de mudanças foi removida. Dados antigos de log são descartados quando a extensão salva os dados compartilhados novamente.

## Estrutura
- `public/manifest.json`: manifesto Owlbear; `public/icon.svg`: ícone.
- `index.html`: popover.
- `src/main.js`: integração SDK, armazenamento e lógica da ficha.
- `src/style.css`: interface.
- `google-apps-script/Code.gs`: endpoint público que sincroniza a extensão com a planilha.
