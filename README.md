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
Esta primeira versão guarda as fichas no metadata da sala para permitir que o Mestre veja todas as fichas sem serviço externo. O metadata de sala é sincronizado com os participantes conectados. A interface esconde as fichas dos outros jogadores, mas isso **não é isolamento de segurança**: um usuário tecnicamente experiente poderia inspecionar os dados sincronizados. Não use esta versão para informações que precisem de confidencialidade real. Uma versão com privacidade forte exigiria armazenamento externo autenticado ou outro mecanismo de autorização.

## Regras não automatizadas
A planilha de origem contém campos que não especificam fórmulas completas para progressão, custos de proficiência ou efeitos derivados. Por isso, esses valores permanecem editáveis/consultivos nesta versão; não inventei regras. A ficha também mantém PV máximo editável, pois a regra de bônus por atributos/características precisa ser confirmada e conciliada com a planilha.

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

## Estrutura
- `public/manifest.json`: manifesto Owlbear; `public/icon.svg`: ícone.
- `index.html`: popover.
- `src/main.js`: integração SDK, armazenamento e lógica da ficha.
- `src/style.css`: interface.
