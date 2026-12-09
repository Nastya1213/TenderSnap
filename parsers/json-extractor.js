
(() => {
  window.TenderSnap = window.TenderSnap || {};

  const MAX_SCRIPT_CHARS = 2_000_000;
  const MAX_DEPTH = 12;
  const MAX_NODES = 30_000;

  const FIELD_ALIASES = {
    number: [
      "tendernumber", "tradenumber", "procurementnumber", "registrationnumber",
      "noticeNumber", "purchaseNumber", "lotNumber", "tradeId", "tenderId",
      "номерзакупки", "номеризвещения", "реестровыйномер", "номерпроцедуры",
      "номерторгов", "номерлота"
    ],
    name: [
      "tendername", "tradename", "purchasename", "lotname", "subject",
      "subjectname", "title", "procurementname", "названиезакупки",
      "наименованиезакупки", "наименованиепроцедуры", "предметзакупки",
      "наименованиелота"
    ],
    organizer: [
      "organizername", "customername", "buyername", " заказчик",
      "организатор", "наименованиезаказчика", "наименованиеорганизатора"
    ],
    place: [
      "deliveryplace", "deliveryaddress", "executionplace", "workplace",
      "contractplace", "address", "region", "местопоставки",
      "местоисполнения", "адреспоставки", "адресвыполненияработ",
      "регионпоставки"
    ],
    deadline: [
      "applicationenddate", "submissiondeadline", "applicationdeadline",
      "bidenddate", "enddate", "deadline", "датазавершенияприема",
      "окончаниеприема заявок", "окончаниеприемазаявок",
      "срокподачизаявок", "датаокончанияподачи"
    ],
    finance: [
      "initialprice", "maximumprice", "maxprice", "nmck", "startprice",
      "contractprice", "totalprice", "price", "начальнаяцена",
      "начальнаямаксимальнаяцена", "нмцк", "суммазакупки",
      "ценаконтракта"
    ]
  };

  const LABELS = {
    number: ["номер закупки", "номер извещения", "реестровый номер", "номер процедуры", "номер торгов"],
    name: ["наименование закупки", "предмет закупки", "наименование процедуры", "наименование лота"],
    organizer: ["организатор", "заказчик", "наименование заказчика"],
    place: ["место поставки", "место исполнения", "адрес поставки", "место выполнения работ"],
    deadline: ["окончание приема заявок", "окончание приёма заявок", "срок подачи заявок", "дата окончания подачи"],
    finance: ["начальная цена", "нмцк", "начальная максимальная цена", "сумма закупки"]
  };

  const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const normalizeKey = (value) => clean(value).toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9]/g, "");

  function isUseful(value) {
    if (typeof value === "number") return Number.isFinite(value) && value > 0;
    if (typeof value !== "string") return false;
    const text = clean(value);
    return text.length >= 2 && text.length <= 1200 && !/^(null|undefined|true|false|\[object object\])$/i.test(text);
  }

  function collectSources() {
    const sources = [];
    const seen = new Set();

    const add = (name, value) => {
      if (!value || (typeof value !== "object" && typeof value !== "string")) return;
      if (seen.has(value)) return;
      seen.add(value);
      sources.push({ name, value });
    };

    // JSON embedded in the HTML (including common SPA hydration containers).
    for (const script of document.querySelectorAll('script[type="application/json"], script#__NEXT_DATA__, script#__NUXT_DATA__, script[id*="state" i], script[id*="data" i]')) {
      const raw = script.textContent || "";
      if (!raw || raw.length > MAX_SCRIPT_CHARS) continue;
      try {
        add(`script#${script.id || "application-json"}`, JSON.parse(raw));
      } catch (_) {
        // Some frameworks store executable JavaScript rather than strict JSON.
      }
    }

    // JSON serialized into common hydration attributes.
    for (const el of document.querySelectorAll("[data-state], [data-props], [data-page], [data-hydration]")) {
      for (const attr of ["data-state", "data-props", "data-page", "data-hydration"]) {
        const raw = el.getAttribute(attr);
        if (!raw || raw.length > MAX_SCRIPT_CHARS) continue;
        try {
          add(`${el.tagName.toLowerCase()}[${attr}]`, JSON.parse(raw));
        } catch (_) {}
      }
    }

    // Deliberately allowlisted global stores; avoid walking arbitrary window properties.
    const globalNames = [
      "__NEXT_DATA__", "__NUXT__", "__INITIAL_STATE__", "__INITIAL_DATA__",
      "__PRELOADED_STATE__", "__APOLLO_STATE__", "__REDUX_STATE__", "__STATE__",
      "__DATA__", "__PINIA__", "initialState", "initialData", "preloadedState",
      "apolloState", "tenderData", "tradeData", "purchaseData"
    ];
    for (const name of globalNames) {
      try {
        if (window[name] && typeof window[name] === "object") add(`window.${name}`, window[name]);
      } catch (_) {}
    }

    return sources;
  }

  function extractFromSources(sources) {
    const best = {};
    const bestScore = {};
    const labelToField = new Map();

    for (const [field, labels] of Object.entries(LABELS)) {
      for (const label of labels) labelToField.set(normalizeKey(label), field);
    }

    const put = (field, value, score, path) => {
      if (!isUseful(value)) return;
      const normalized = clean(value);
      if ((bestScore[field] ?? -1) < score) {
        best[field] = normalized;
        bestScore[field] = score;
        best[`${field}Path`] = path;
      }
    };

    let visited = 0;
    for (const source of sources) {
      const stack = [{ value: source.value, path: source.name, depth: 0 }];
      const seenObjects = new WeakSet();

      while (stack.length && visited < MAX_NODES) {
        const current = stack.pop();
        const value = current.value;
        visited++;

        if (!value || typeof value !== "object" || current.depth > MAX_DEPTH) continue;
        if (seenObjects.has(value)) continue;
        seenObjects.add(value);

        if (Array.isArray(value)) {
          for (let i = 0; i < value.length; i++) {
            stack.push({ value: value[i], path: `${current.path}[${i}]`, depth: current.depth + 1 });
          }
          continue;
        }

        // Common label/value records: { label: "Заказчик", value: "..." }.
        const label = normalizeKey(value.label ?? value.name ?? value.title ?? value.caption);
        const labelField = labelToField.get(label);
        if (labelField && value.value != null) {
          put(labelField, value.value, 90 - current.depth, `${current.path}.value`);
        }

        for (const [key, child] of Object.entries(value)) {
          const keyNorm = normalizeKey(key);
          for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
            if (aliases.some((alias) => normalizeKey(alias) === keyNorm)) {
              const score = 100 - current.depth * 2 + (typeof child === "string" ? 2 : 0);
              if (typeof child === "string" || typeof child === "number") {
                put(field, child, score, `${current.path}.${key}`);
              } else if (child && typeof child === "object") {
                const nestedValue = child.value ?? child.name ?? child.title ?? child.text;
                put(field, nestedValue, score - 5, `${current.path}.${key}`);
              }
            }
          }
          if (child && typeof child === "object") {
            stack.push({ value: child, path: `${current.path}.${key}`, depth: current.depth + 1 });
          }
        }
      }
    }

    return { data: best, visited };
  }

  window.TenderSnap.jsonExtractor = {
    extract() {
      const sources = collectSources();
      const result = extractFromSources(sources);
      const data = {};
      for (const field of ["number", "name", "organizer", "place", "deadline", "finance"]) {
        if (result.data[field]) data[field] = result.data[field];
      }
      return {
        data,
        diagnostics: {
          sourceCount: sources.length,
          sourceNames: sources.map((source) => source.name),
          visitedNodes: result.visited,
          matchedFields: Object.keys(data)
        }
      };
    }
  };
})();
 