import OBR from "@owlbear-rodeo/sdk";

const OVERLAY_ID = "com.mundodecultivo.sheet/combat-results-overlay";

OBR.onReady(async () => {
  try {
    await OBR.modal.close(OVERLAY_ID).catch(() => {});
    await OBR.modal.open({
      id: OVERLAY_ID,
      url: "/combat-overlay.html",
      fullScreen: true,
      hideBackdrop: true,
      hidePaper: true,
      disablePointerEvents: true
    });
  } catch (error) {
    console.error("Não foi possível abrir o aviso de rolagem", error);
  }
});
