import OBR from "@owlbear-rodeo/sdk";

const NS = "com.mundodecultivo.sheet";

function formatNumber(value) {
  return Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function resultMessage(result) {
  const who = result.playerName || "Jogador";
  const weapon = result.weaponName || "arma";
  if (result.kind === "attack") {
    return `${who} atacou com ${weapon}: ${result.dieTotal} + Físico ${result.physical} = ${formatNumber(result.total)}`;
  }
  return `${who} rolou dano de ${weapon}: (${result.dieTotal} + ⌊Físico ${result.physical} ÷ 2⌋ ${result.physicalHalf}) × ${formatNumber(result.multiplier)} (${result.proficiencyName}, nível ${result.level}) = ${formatNumber(result.total)}`;
}

OBR.onReady(() => {
  OBR.broadcast.onMessage(`${NS}/combat-result`, event => {
    const result = event.data;
    if (!result || !["attack", "damage"].includes(result.kind) || !Number.isFinite(result.total)) return;
    OBR.notification.show(resultMessage(result), "INFO");
  });
});
