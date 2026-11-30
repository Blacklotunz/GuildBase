const state = { data: null, query: "", band: "all" };

const $ = (selector, root = document) => root.querySelector(selector);
const formatNumber = new Intl.NumberFormat("it-IT");

function formatDate(value, includeTime = true) {
  if (!value) return "mai";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "non disponibile";
  const options = includeTime
    ? { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }
    : { day: "2-digit", month: "short" };
  return new Intl.DateTimeFormat("it-IT", options).format(date);
}

function observedLabel(value) {
  if (!value) return "momento non disponibile";
  return `osservato il ${formatDate(value)}`;
}

function professionLabel(item) {
  const current = formatNumber.format(item.current);
  const score = item.max == null ? current : `${current}/${formatNumber.format(item.max)}`;
  return `${item.name} ${score}`;
}

function renderStatus(data) {
  $("#member-count").textContent = formatNumber.format(data.member_count || 0);
  $("#updated-at").textContent = data.last_success_at ? formatDate(data.last_success_at) : "in attesa";
  const banner = $("#source-status");
  if (data.scan?.status === "ok") {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  banner.dataset.status = data.scan?.status || "error";
  banner.textContent = data.scan?.message || "La fonte non è disponibile in questo momento.";
}

function renderNews(data) {
  const target = $("#news-list");
  target.replaceChildren();
  if (!data.events?.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = data.member_count
      ? "Prima fotografia salvata. Le novità compariranno dopo una scansione successiva."
      : "Nessuna scansione reale disponibile. Il roster comparirà dopo la configurazione della fonte.";
    target.append(empty);
    return;
  }
  data.events.slice(0, 6).forEach((event) => {
    const item = document.createElement("article");
    item.className = "timeline-item";
    const text = document.createElement("p");
    text.textContent = event.label;
    const time = document.createElement("time");
    time.dateTime = event.observed_at;
    time.textContent = observedLabel(event.observed_at);
    item.append(text, time);
    target.append(item);
  });
}

function bands(members) {
  const present = [...new Set(members.map((member) => Math.floor(member.level / 10) * 10))].sort((a, b) => a - b);
  return present.map((start) => ({ id: String(start), label: `${start}–${start + 9}`, start }));
}

function renderFilters(data) {
  const target = $("#level-filters");
  target.replaceChildren();
  const options = [{ id: "all", label: "Tutti" }, ...bands(data.members || [])];
  if (!options.some((option) => option.id === state.band)) state.band = "all";
  options.forEach((option) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "filter-button";
    button.textContent = option.label;
    button.setAttribute("aria-pressed", String(option.id === state.band));
    button.addEventListener("click", () => {
      state.band = option.id;
      renderFilters(data);
      renderRoster(data);
    });
    target.append(button);
  });
}

function detailRows(member) {
  const events = [...(member.progress_7d || []), ...(member.equipment_changes_7d || [])]
    .sort((a, b) => b.observed_at.localeCompare(a.observed_at));
  if (!events.length) {
    const empty = document.createElement("p");
    empty.className = "detail-empty";
    empty.textContent = "Nessun cambiamento verificato negli ultimi sette giorni.";
    return [empty];
  }
  return events.map((event) => {
    const row = document.createElement("div");
    row.className = "progress-row";
    const text = document.createElement("span");
    text.textContent = event.kind.startsWith("equipment:")
      ? `${event.detail.before_name || "Oggetto"} → ${event.detail.after_name || "nuovo oggetto"}`
      : event.label;
    row.append(text);
    return row;
  });
}

function memberCard(member) {
  const fragment = $("#member-template").content.cloneNode(true);
  const card = $(".member-card", fragment);
  card.style.setProperty("--class-color", member.class?.color || "#9ba4b0");
  $(".member-name", card).textContent = member.name;
  $(".member-class", card).textContent = member.class?.name || "Classe non disponibile";
  $(".member-level strong", card).textContent = member.level;
  const professions = member.primary_professions || [];
  const eligible = member.details_eligible ?? member.level >= 10;
  if (!eligible) {
    const notice = document.createElement("p");
    notice.className = "availability-notice";
    notice.textContent = "Dettagli disponibili dal livello 10";
    $(".member-summary", card).after(notice);
  } else if (!member.freshness?.professions && !member.freshness?.equipment) {
    const notice = document.createElement("p");
    notice.className = "availability-notice";
    notice.textContent = "Dettagli temporaneamente non disponibili";
    $(".member-summary", card).after(notice);
  }
  $(".member-professions", card).textContent = professions.length
    ? professions.map(professionLabel).join(" · ")
    : "Professioni non disponibili";
  const secondary = $(".secondary-list", card);
  if (member.secondary_professions?.length) {
    member.secondary_professions.forEach((item) => {
      const chip = document.createElement("span");
      chip.className = "profession-chip";
      chip.textContent = professionLabel(item);
      secondary.append(chip);
    });
  } else {
    const empty = document.createElement("p");
    empty.className = "detail-empty";
    empty.textContent = "Non disponibili dalla fonte.";
    secondary.append(empty);
  }
  $(".progress-list", card).append(...detailRows(member));
  const dates = Object.values(member.freshness || {}).filter(Boolean).sort();
  $(".freshness", card).textContent = dates.length
    ? `Dati verificati: ${formatDate(dates.at(-1))}`
    : "Data di verifica non disponibile";
  const button = $(".member-summary", card);
  const details = $(".member-details", card);
  const detailId = `details-${member.id}`.replace(/[^a-zA-Z0-9_-]/g, "-");
  details.id = detailId;
  button.setAttribute("aria-controls", detailId);
  button.addEventListener("click", () => {
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", String(!expanded));
    details.hidden = expanded;
  });
  return fragment;
}

function renderRoster(data) {
  const target = $("#roster-list");
  target.replaceChildren();
  const query = state.query.trim().toLocaleLowerCase("it");
  const filtered = (data.members || []).filter((member) => {
    const matchesBand = state.band === "all" || Math.floor(member.level / 10) * 10 === Number(state.band);
    const haystack = [member.name, member.class?.name, ...(member.primary_professions || []).map((p) => p.name)]
      .join(" ").toLocaleLowerCase("it");
    return matchesBand && (!query || haystack.includes(query));
  });
  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = data.members?.length
      ? "Nessun personaggio corrisponde a questo filtro."
      : "Il roster reale non è ancora disponibile.";
    target.append(empty);
    return;
  }
  filtered.forEach((member) => target.append(memberCard(member)));
}

async function start() {
  try {
    const response = await fetch("data/site.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.data = await response.json();
    renderStatus(state.data);
    renderNews(state.data);
    renderFilters(state.data);
    renderRoster(state.data);
  } catch (_error) {
    const fallback = {
      member_count: 0, members: [], events: [], last_success_at: null,
      scan: { status: "error", message: "Impossibile caricare i dati del tracker. Riprova tra poco." },
    };
    renderStatus(fallback);
    renderNews(fallback);
    renderFilters(fallback);
    renderRoster(fallback);
  }
}

$("#search").addEventListener("input", (event) => {
  state.query = event.target.value;
  if (state.data) renderRoster(state.data);
});

start();

