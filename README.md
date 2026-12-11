# Mundo de Cultivo para Owlbear Rodeo

Extensão de fichas para campanhas de *Mundo de Cultivo*, integrada ao Owlbear Rodeo. O projeto reúne gerenciamento de personagens, ferramentas do mestre, inventário, equipamentos e rolagens de combate em uma interface dentro da sala.

## Recursos

- Fichas de jogadores e fichas independentes do mestre.
- Atributos, recursos, cultivo, experiência, artes, proficiências, características de Destino e anotações.
- Catálogo compartilhado para itens e demais registros da campanha.
- Inventário com busca, filtros por tipo, efeitos de itens e gerenciamento de equipamentos.
- Rolagens de ataque e dano integradas ao Dice+.
- Iniciativa e acompanhamento de batalha.
- Salvamento na sala do Owlbear Rodeo ou sincronização com Google Sheets por meio de Google Apps Script.
- Importação e exportação de fichas para uso do mestre.

## Requisitos

- Node.js 20 ou superior.
- npm.
- Uma sala no Owlbear Rodeo para executar e validar a extensão.

## Desenvolvimento local

Instale as dependências e inicie o servidor de desenvolvimento:

```bash
npm install
npm run dev
```

O Vite exibirá o endereço local. Para carregar a extensão durante o desenvolvimento, disponibilize o manifesto em um endereço acessível ao Owlbear Rodeo e configure a origem de desenvolvimento conforme necessário.

## Compilação

```bash
npm run build
```

Os arquivos prontos para publicação são gerados em `dist/`.

## Publicação

Hospede o conteúdo de `dist/` em um serviço de hospedagem estática com HTTPS. Registre no Owlbear Rodeo o endereço público do arquivo `manifest.json` publicado e habilite a extensão na sala. O manifesto utiliza caminhos relativos para os recursos da extensão.

## Armazenamento

Por padrão, os dados são armazenados nos metadados da sala do Owlbear Rodeo. Também é possível configurar uma planilha do Google Sheets usando o backend em `google-apps-script/Code.gs`.

### Configuração do Google Sheets

1. Crie ou abra um projeto do Google Apps Script para a planilha que será usada.
2. Copie o conteúdo de `google-apps-script/Code.gs` para o projeto.
3. No Apps Script, configure `SPREADSHEET_ID` com o ID da planilha de destino. O arquivo distribuído contém apenas um valor de exemplo; mantenha o ID real fora do repositório.
4. Implante o script como um app da Web, executado com a conta proprietária da planilha. Configure o acesso necessário para os participantes da sala e autorize as permissões solicitadas pelo Google.
5. Copie a URL de implantação terminada em `/exec`.
6. Na extensão, abra **Ficha mestra → Conectar Google Sheets** e informe a URL de implantação. A extensão gera e armazena um identificador UUID para a sala nos metadados do Owlbear Rodeo.

O Apps Script utiliza a versão 2 do formato de armazenamento, com uma linha por ficha e registros separados para as fichas independentes e o catálogo. Ao conectar, os dados atuais são transferidos para a planilha. As alterações são gravadas pelo botão **Salvar mudanças**.

> Um app da Web acessível sem autenticação permite que qualquer pessoa com o endereço do Apps Script e o UUID da sala tente acessar os dados daquela sala. Utilize esse modo somente quando esse nível de acesso for apropriado para a campanha.

## Estrutura do projeto

- `public/manifest.json`: manifesto da extensão.
- `public/icon.svg`: ícone da extensão.
- `index.html`: interface principal.
- `src/main.js`: integração com o SDK do Owlbear Rodeo e lógica das fichas.
- `src/style.css`: estilos da interface principal.
- `src/background.js`: inicialização dos recursos em segundo plano.
- `src/combat-overlay.js` e `src/combat-overlay.css`: notificações de combate compartilhadas na sala.
- `src/initiative-overlay.js` e `src/initiative-overlay.css`: interface do rastreador de iniciativa.
- `google-apps-script/Code.gs`: backend opcional para sincronização com Google Sheets.

## Scripts disponíveis

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Inicia o servidor de desenvolvimento do Vite. |
| `npm run build` | Gera a versão de produção em `dist/`. |
| `npm run preview` | Serve localmente a compilação de produção. |
