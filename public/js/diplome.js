/** Diplôme de Cui-Cui : carte du carnet et image à partager. */

export function diplomaTitle(category) {
  const name = String(category || "").trim();
  return /^[aeiouyàâéèêîôû]/i.test(name) ? `Diplôme d’${name}` : `Diplôme de ${name}`;
}

export function diplomaDate(day) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ""));
  if (!match) return "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export function diplomaFileName(diploma) {
  const slug = String(diploma.categoryId || "categorie").replace(/[^a-z0-9-]/gi, "");
  return `diplome-quiquiz-${slug}.png`;
}

/** Seuls le pseudo, la catégorie et la date vont sur l’image. */
export function diplomaContent(diploma) {
  const pseudo = String(diploma.pseudo || "").trim();
  return {
    pseudo: pseudo && !pseudo.includes("@") ? pseudo : "Joueur",
    title: diplomaTitle(diploma.category),
    category: String(diploma.category || ""),
    date: diplomaDate(diploma.day),
    total: Number(diploma.total) || 0,
  };
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, x, y, maxWidth, size, weight, family) {
  let current = size;
  ctx.font = `${weight} ${current}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && current > 18) {
    current -= 2;
    ctx.font = `${weight} ${current}px ${family}`;
  }
  ctx.fillText(text, x, y);
}

export async function drawDiploma(diploma) {
  const content = diplomaContent(diploma);
  const display = '"Fredoka", "Segoe UI", sans-serif';
  const body = '"Nunito", "Segoe UI", sans-serif';
  try {
    await Promise.all([document.fonts.load(`700 60px ${display}`), document.fonts.load(`700 30px ${body}`)]);
  } catch {
    /* polices de secours */
  }
  const mascot = await loadImage("assets/mascot/victory.webp");

  const width = 1200;
  const height = 850;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const ink = "#1a2744";

  ctx.fillStyle = "#e8f1fc";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = ink;
  roundRect(ctx, 52, 52, width - 90, height - 90, 36);
  ctx.fill();
  ctx.fillStyle = "#fffdf4";
  roundRect(ctx, 40, 40, width - 90, height - 90, 36);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = ink;
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#d9a400";
  ctx.setLineDash([16, 12]);
  roundRect(ctx, 72, 72, width - 154, height - 154, 22);
  ctx.stroke();
  ctx.setLineDash([]);

  const cx = width / 2 - 5;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = "#2f6fe0";
  fitText(ctx, "QuiQuiz", cx, 150, 600, 44, 700, display);
  ctx.fillStyle = ink;
  fitText(ctx, content.title, cx, 240, 940, 72, 700, display);
  ctx.fillStyle = "#5a6a86";
  fitText(ctx, "Cui-Cui remet ce diplôme à", cx, 305, 900, 30, 700, body);
  ctx.fillStyle = "#2f6fe0";
  fitText(ctx, content.pseudo, cx, 395, 940, 78, 700, display);
  ctx.fillStyle = ink;
  fitText(ctx, `pour avoir réussi les ${content.total} tests Or de la catégorie`, cx, 460, 940, 30, 700, body);
  fitText(ctx, content.category, cx, 510, 940, 40, 700, display);

  if (mascot) {
    const size = 210;
    const ratio = mascot.naturalWidth / mascot.naturalHeight || 1;
    ctx.drawImage(mascot, cx - (size * ratio) / 2, 540, size * ratio, size);
  }

  const sx = 960;
  const sy = 650;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-0.14);
  ctx.beginPath();
  ctx.arc(0, 0, 78, 0, Math.PI * 2);
  ctx.fillStyle = "#fbe7a1";
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#9a7400";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#9a7400";
  ctx.textBaseline = "middle";
  fitText(ctx, "Or", 0, 2, 100, 52, 700, display);
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = "#5a6a86";
  fitText(ctx, "Remis le", 120, 630, 300, 26, 700, body);
  ctx.fillStyle = ink;
  fitText(ctx, content.date, 120, 672, 340, 34, 700, display);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("canvas"))), "image/png");
  });
}

export function downloadDiploma(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Feuille de partage si elle accepte l’image, sinon téléchargement. */
export async function shareDiploma(blob, diploma, { nav = globalThis.navigator, download = downloadDiploma } = {}) {
  const fileName = diplomaFileName(diploma);
  const file = typeof File === "function" ? new File([blob], fileName, { type: "image/png" }) : null;
  const data = file ? { files: [file], title: diplomaTitle(diploma.category) } : null;
  if (data && typeof nav?.share === "function" && nav.canShare?.(data)) {
    try {
      await nav.share(data);
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelled";
    }
  }
  download(blob, fileName);
  return "downloaded";
}

export function canShareFiles(nav = globalThis.navigator) {
  try {
    return typeof nav?.share === "function" && Boolean(nav.canShare?.({ files: [new File([""], "d.png", { type: "image/png" })] }));
  } catch {
    return false;
  }
}

export function renderDiplomaCard(h, diploma, { mascot, onOpen }) {
  if (!diploma) return null;
  const title = diplomaTitle(diploma.category);
  const bar = h("span", { class: "diploma-bar-fill" });
  bar.style.width = `${Math.round((diploma.passed / Math.max(1, diploma.total)) * 100)}%`;
  return h(
    "section",
    { class: diploma.earned ? "diploma-card is-earned" : "diploma-card", "aria-label": title },
    h("img", { class: "diploma-mascot", src: mascot, alt: "", width: "72", height: "72", decoding: "async" }),
    h(
      "div",
      { class: "diploma-copy" },
      h("h3", { text: title }),
      diploma.earned
        ? h("p", { class: "meta", text: `Remis par Cui-Cui le ${diplomaDate(diploma.day)}` })
        : h("p", {
            class: "meta",
            text: `${diploma.passed} test${diploma.passed > 1 ? "s" : ""} Or réussi${diploma.passed > 1 ? "s" : ""} sur ${diploma.total}`,
          }),
      diploma.earned
        ? h("button", { class: "btn diploma-open", type: "button", text: "Voir mon diplôme", onClick: () => onOpen(diploma) })
        : h(
            "div",
            {
              class: "diploma-bar",
              role: "progressbar",
              "aria-label": title,
              "aria-valuemin": "0",
              "aria-valuemax": String(diploma.total),
              "aria-valuenow": String(diploma.passed),
            },
            bar,
          ),
    ),
  );
}

export async function openDiploma(h, diploma) {
  const blob = await drawDiploma(diploma);
  const url = URL.createObjectURL(blob);
  const content = diplomaContent(diploma);
  const status = h("p", { class: "meta diploma-status", role: "status" });
  const shareable = canShareFiles();
  const dialog = h(
    "dialog",
    { class: "diploma-dialog", "aria-label": content.title },
    h("img", {
      class: "diploma-preview",
      src: url,
      alt: `${content.title} remis à ${content.pseudo} le ${content.date}`,
    }),
    status,
    h(
      "div",
      { class: "diploma-actions" },
      h("button", {
        class: "btn",
        type: "button",
        "data-diploma-share": "true",
        text: shareable ? "Partager" : "Télécharger l’image",
        onClick: async () => {
          const outcome = await shareDiploma(blob, diploma);
          status.textContent = outcome === "downloaded" ? "Image téléchargée." : "";
        },
      }),
      shareable
        ? h("button", {
            class: "btn secondary",
            type: "button",
            text: "Télécharger",
            onClick: () => {
              downloadDiploma(blob, diplomaFileName(diploma));
              status.textContent = "Image téléchargée.";
            },
          })
        : null,
      h("button", { class: "btn secondary", type: "button", text: "Fermer", onClick: () => dialog.close() }),
    ),
  );
  dialog.addEventListener("close", () => {
    URL.revokeObjectURL(url);
    dialog.remove();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
}
