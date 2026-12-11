import OBR from "@owlbear-rodeo/sdk";
import "./combat-overlay.css";

const NS = "com.mundodecultivo.sheet";
const toastRoot = document.querySelector("#combat-toasts");

function number(value) {
  return Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function showResult(data) {
  if (!data || !["attack", "damage"].includes(data.kind) || !Number.isFinite(data.total)) return;
  const card = document.createElement("article");
  card.className = `combat-toast ${data.kind === "attack" ? "attack-toast" : "damage-toast"}`;

  const heading = document.createElement("div");
  heading.className = "toast-heading";
  const character = document.createElement("b");
  character.className = "toast-character";
  character.textContent = data.characterName || "Personagem";
  const kind = document.createElement("span");
  kind.className = "toast-kind";
  kind.textContent = data.kind === "attack" ? "ATAQUE" : "DANO";
  heading.append(character, kind);

  const weapon = document.createElement("div");
  weapon.className = "toast-weapon";
  weapon.textContent = `${data.playerName || "Jogador"} · ${data.weaponName || "Arma"}`;

  const formula = document.createElement("div");
  formula.className = "toast-formula";
  const attributeName = data.attributeName || "Físico";
  const attributeValue = Number.isFinite(data.attributeValue) ? data.attributeValue : Number(data.physical) || 0;
  if (data.kind === "attack") {
    formula.textContent = `${data.dieTotal} + ${attributeName} ${attributeValue} =`;
  } else {
    const attributeHalf = Number.isFinite(data.attributeHalf) ? data.attributeHalf : Math.floor(attributeValue / 2);
    formula.textContent = `(${data.dieTotal} + ⌊${attributeName} ${attributeValue} ÷ 2⌋ ${attributeHalf}) × ${number(data.multiplier)} · ${data.proficiencyName || "Sem proficiência compatível"}, nível ${data.level} =`;
  }

  const total = document.createElement("strong");
  total.className = "toast-total";
  total.textContent = number(data.total);
  const resultLine = document.createElement("div");
  resultLine.className = "toast-result";
  resultLine.append(formula, total);

  const timer = document.createElement("div");
  timer.className = "toast-timer";
  card.append(heading, weapon, resultLine, timer);
  toastRoot.append(card);
  setTimeout(() => {
    card.classList.add("toast-exit");
    setTimeout(() => card.remove(), 250);
  }, 6500);
}

OBR.onReady(() => {
  OBR.broadcast.onMessage(`${NS}/combat-result`, event => showResult(event.data));
});
