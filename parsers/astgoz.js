window.TenderSnap.parsers["astgoz.ru"] = async ({ clean }) => {
  const getAstGozField = (labelPatterns, root = document) => {
    const patterns = (Array.isArray(labelPatterns) ? labelPatterns : [labelPatterns]).map((p) =>
      p.toLowerCase().replace(/:$/, "").trim()
    );

    const groups = Array.from(root.querySelectorAll(".form-group"));

    for (const pat of patterns) {
      for (const grp of groups) {
        const labelEl = grp.querySelector(".form-group__label-text") || grp.querySelector("label");
        if (!labelEl) continue;

        const lblTxt = clean(labelEl.textContent).toLowerCase().replace(/:$/, "").trim();
        if (!lblTxt) continue;
        if (!(lblTxt === pat || lblTxt.includes(pat))) continue;

        const contentEl = grp.querySelector(".form-group__content");
        if (!contentEl) continue;

        const inputEl = contentEl.querySelector("input:not([type='checkbox']):not([type='hidden'])");
        if (inputEl && clean(inputEl.value)) {
          return clean(inputEl.value);
        }

        const viewTextEl = contentEl.querySelector(".form-control.for-view, [data-astsn-node='text']");
        if (viewTextEl && clean(viewTextEl.textContent)) {
          return clean(viewTextEl.textContent);
        }

        const fallbackTxt = clean(contentEl.textContent);
        if (fallbackTxt) return fallbackTxt;
      }
    }

    return "";
  };

  // 1. Номер публикации / извещения
  const numRaw =
    getAstGozField(["Номер публикации", "Номер извещения", "Номер закупки", "Номер процедуры"]) ||
    "";
  const number = numRaw
    ? (numRaw.startsWith("№") ? numRaw : `№ ${numRaw}`)
    : "Не найдено";

  // 2. Наименование публикации / закупки
  const name =
    getAstGozField([
      "Наименование публикации",
      "Наименование закупки",
      "Наименование процедуры",
      "Предмет договора"
    ]) || "Не найдено";

  // 3. Организатор + ИНН
  const orgBlock = document.querySelector('[data-binding="customer"]') || document;
  let organizer =
    getAstGozField(["Наименование организации"], orgBlock) ||
    getAstGozField(["Наименование организатора", "Организатор", "Заказчик"]) ||
    "Не найдено";

  const inn = getAstGozField(["ИНН"], orgBlock);
  if (inn && organizer !== "Не найдено" && !organizer.includes(inn)) {
    organizer += ` (ИНН ${inn})`;
  }

  // 4. Место исполнения / поставки
  const place =
    getAstGozField([
      "Место поставки",
      "Место исполнения",
      "Адрес поставки",
      "Регион поставки",
      "Место нахождения"
    ]) || "Не указано";

  // 5. Прием заявок до / окончание подачи
  const deadline =
    getAstGozField([
      "Дата и время окончания подачи заявок",
      "Дата окончания срока подачи заявок",
      "Окончание подачи заявок",
      "Дата и время окончания публикации"
    ]) || "Не найдено";

  // 6. Финансы
  const finParts = [];
  const startPrice = getAstGozField([
    "Начальная (максимальная) цена договора",
    "Начальная (максимальная) цена контракта",
    "Начальная цена"
  ]);
  if (startPrice) {
    finParts.push(`Начальная цена: ${startPrice}`);
  }

  const bidSec = getAstGozField(["Размер обеспечения заявки", "Обеспечение заявки"]);
  if (bidSec) {
    finParts.push(`Обеспечение заявки: ${bidSec}`);
  }

  const contractSec = getAstGozField([
    "Размер обеспечения исполнения договора",
    "Обеспечение исполнения договора",
    "Обеспечение договора"
  ]);
  if (contractSec) {
    finParts.push(`Обеспечение договора: ${contractSec}`);
  }

  return {
    number,
    name,
    organizer,
    place,
    deadline,
    finance: finParts.length > 0 ? finParts.join(" | ") : "Не найдено",
    sources: location.href
  };
};

window.TenderSnap.detectors.push((host) => {
  if (host.includes("astgoz") || document.querySelector(".astsn-panel")) {
    return "astgoz.ru";
  }
  return null;
});