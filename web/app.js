const state = { data: null, query: "", band: "all", selection: null, cardSerial: 0 };
const SELECTION_KEY = "guildbase.characters.v1";
const ENGLISH_PROFESSIONS = {129: "First Aid", 164: "Blacksmithing", 165: "Leatherworking", 171: "Alchemy", 182: "Herbalism", 185: "Cooking", 186: "Mining", 197: "Tailoring", 202: "Engineering", 333: "Enchanting", 356: "Fishing", 393: "Skinning"};

function romeDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  return ["year", "month", "day"].map((type) => parts.find((part) => part.type === type).value).join("-");
}

function todayChanges(data, now = new Date()) {
  return (data.events || []).filter((event) =>
    (event.kind === "level" || event.kind.startsWith("profession:")) &&
    Number.isFinite(event.before) && Number.isFinite(event.after) && event.after > event.before &&
    romeDay(event.observed_at) === romeDay(now));
}

function readSelection(storage) {
  try {
    const raw = (storage ?? window.localStorage).getItem(SELECTION_KEY);
    if (!raw) return { ids: [], dismissed: false };
    const value = JSON.parse(raw);
    if (value.version !== 1 || !Array.isArray(value.ids) || !value.ids.every((id) => typeof id === "string")) throw new Error("Invalid preference");
    return { ids: [...new Set(value.ids)], dismissed: value.dismissed === true };
  } catch (_) { return { ids: [], dismissed: false }; }
}

function saveSelection(value, storage) {
  try {
    (storage ?? window.localStorage).setItem(SELECTION_KEY, JSON.stringify({ version: 1, ...value }));
    return true;
  } catch (_) { return false; }
}

function nameOrder(a, b) {
  return a.name.localeCompare(b.name, "en") || String(a.id).localeCompare(String(b.id), "en");
}

function personalMembers(data, ids) {
  return (data.members || []).filter((m) => ids.includes(String(m.id))).sort((a, b) => b.level - a.level || nameOrder(a, b));
}

function professionGroups(data) {
  const groups = new Map();
  for (const member of data.members || []) {
    for (const p of [...(member.primary_professions || []), ...(member.secondary_professions || [])]) {
      const key = String(p.id ?? p.name);
      if (!groups.has(key)) groups.set(key, { id: key, name: ENGLISH_PROFESSIONS[p.id] || p.name, people: new Map() });
      const group = groups.get(key);
      const item = { ...p, id: String(member.id), name: member.name, observed_at: p.observed_at || member.freshness?.professions };
      const old = group.people.get(item.id);
      if (!old || (!Number.isFinite(old.current) && Number.isFinite(item.current)) || item.current > old.current) group.people.set(item.id, item);
    }
  }
  return [...groups.values()].map((group) => {
    const people = [...group.people.values()].sort((a, b) =>
      (Number.isFinite(b.current) ? b.current : -Infinity) - (Number.isFinite(a.current) ? a.current : -Infinity) || nameOrder(a, b));
    const maximum = people.find((p) => Number.isFinite(p.current))?.current;
    return { ...group, people, maximum, leaders: people.filter((p) => Number.isFinite(p.current) && p.current === maximum) };
  }).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

const $ = (selector, root = document) => root.querySelector(selector);
const formatNumber = new Intl.NumberFormat("it-IT");

function formatDate(value, includeTime = true) {
  if (!value) return "mai";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "non disponibile";
  const options = includeTime
    ? { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }
    : { day: "2-digit", month: "short" };
  return new Intl.DateTimeFormat("it-IT", { ...options, timeZone: "Europe/Rome" }).format(date);
}

function observedLabel(value) {
  if (!value) return "momento non disponibile";
  return `osservato il ${formatDate(value)}`;
}

function professionLabel(item) {
  const current = Number.isFinite(item.current) ? formatNumber.format(item.current) : "dato non disponibile";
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

function renderToday(data) {
  const target = $("#today-list");
  target.replaceChildren();
  const events = todayChanges(data);
  if (!events.length) {
    const message = document.createElement("p");
    message.className = "empty-state";
    message.textContent = data.history?.has_comparison
      ? "Nessun incremento osservato oggi."
      : "Storico insufficiente: la prima osservazione stabilisce il punto di partenza.";
    target.append(message);
  }
  for (const event of events) {
    const row = document.createElement("article");
    row.className = "timeline-item";
    const text = document.createElement("p");
    text.textContent = `${event.member_name} · ${event.kind === "level" ? "Livello" : event.detail?.profession || "Professione"}: ${event.before} → ${event.after}`;
    const note = document.createElement("small");
    note.textContent = event.detail?.observed_since
      ? `Osservato tra le scansioni del ${formatDate(event.detail.observed_since)} e del ${formatDate(event.observed_at)}`
      : `Variazione tra scansioni, rilevata il ${formatDate(event.observed_at)}`;
    row.append(text, note);
    target.append(row);
  }
}

function renderPersonal(data) {
  const target = $("#personal-list");
  target.replaceChildren();
  const selected = personalMembers(data, state.selection.ids);
  if (!selected.length) {
    const message = document.createElement("p");
    message.className = "empty-state";
    message.textContent = state.selection.ids.length ? "I personaggi selezionati non sono presenti nel roster attuale. Puoi modificare la selezione." : "Seleziona i personaggi da tenere in evidenza.";
    target.append(message);
  } else {
    target.append(memberCard(selected[0]));
    if (selected.length > 1) {
      const others = document.createElement("details");
      const title = document.createElement("summary");
      title.textContent = `Altri miei personaggi (${selected.length - 1})`;
      others.append(title);
      selected.slice(1).forEach((member) => others.append(memberCard(member)));
      target.append(others);
    }
    if (selected.length !== state.selection.ids.length) {
      const note = document.createElement("p");
      note.textContent = "Alcuni personaggi selezionati non sono presenti nel roster attuale.";
      target.append(note);
    }
  }
}

function openPicker(data) {
  const options = $("#personal-options");
  options.replaceChildren();
  [...data.members].sort(nameOrder).forEach((member) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = String(member.id);
    input.checked = state.selection.ids.includes(input.value);
    const text = document.createElement("span");
    text.textContent = `${member.name} · livello ${member.level}`;
    label.append(input, text);
    options.append(label);
  });
  $("#personal-picker").hidden = false;
}

function renderProfessions(data) {
  const target = $("#profession-list");
  target.replaceChildren();
  const unknown = data.members.filter((member) => !member.freshness?.professions).length;
  $("#profession-coverage").textContent = `Tutta la gilda · primarie e secondarie. ${unknown} personaggi con dati professioni non disponibili; non sono conteggiati come privi di professioni.`;
  for (const group of professionGroups(data)) {
    const card = document.createElement("details");
    card.className = "profession-card";
    const summary = document.createElement("summary");
    const title = document.createElement("strong");
    title.textContent = group.name;
    const lead = document.createElement("span");
    lead.textContent = group.leaders.length ? `${group.maximum} punti · ${group.leaders.map((p) => p.name).join(", ")}` : "Punteggio non disponibile";
    summary.append(title, lead);
    card.append(summary);
    const list = document.createElement("ol");
    for (const person of group.people) {
      const row = document.createElement("li");
      const score = Number.isFinite(person.current) ? `${person.current}${Number.isFinite(person.max) ? `/${person.max}` : ""}` : "dato non disponibile";
      row.textContent = `${person.name} · ${score}`;
      const note = document.createElement("small");
      const outdated = !person.observed_at || person.observed_at < data.last_success_at || Date.now() - Date.parse(person.observed_at) > 6 * 3600000;
      note.textContent = `${outdated ? "Dato non aggiornato · " : "Osservato il "}${formatDate(person.observed_at)}`;
      row.append(note);
      list.append(row);
    }
    card.append(list);
    target.append(card);
  }
  if (!target.children.length) target.textContent = "Nessun dato professioni disponibile.";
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
    : member.freshness?.professions ? "Nessuna professione primaria rilevata" : "Professioni non disponibili";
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
    empty.textContent = member.freshness?.professions ? "Nessuna professione secondaria rilevata." : "Dati non disponibili dalla fonte.";
    secondary.append(empty);
  }
  $(".progress-list", card).append(...detailRows(member));
  const dates = Object.values(member.freshness || {}).filter(Boolean).sort();
  $(".freshness", card).textContent = dates.length
    ? `Dati verificati: ${formatDate(dates.at(-1))}`
    : "Data di verifica non disponibile";
  const button = $(".member-summary", card);
  const details = $(".member-details", card);
  const detailId = `details-${member.id}-${state.cardSerial++}`.replace(/[^a-zA-Z0-9_-]/g, "-");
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
    renderToday(state.data);
    state.selection = readSelection();
    renderPersonal(state.data);
    renderProfessions(state.data);
    if (!state.selection.dismissed && !state.selection.ids.length && state.data.members.length) openPicker(state.data);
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

if (typeof document !== "undefined") {
$("#search").addEventListener("input", (event) => {
  state.query = event.target.value;
  if (state.data) renderRoster(state.data);
});

$("#edit-personal").addEventListener("click", () => {
  if (state.data) { openPicker(state.data); $("#personal-options input")?.focus(); }
});
function finishSelection(ids) {
  state.selection = { ids, dismissed: true };
  const saved = saveSelection(state.selection);
  $("#personal-picker").hidden = true;
  renderPersonal(state.data);
  $("#edit-personal").textContent = saved ? "Modifica i miei personaggi" : "Modifica i miei personaggi (salvataggio non disponibile)";
  $("#edit-personal").focus();
}
$("#personal-picker").addEventListener("submit", (event) => {
  event.preventDefault();
  finishSelection([...document.querySelectorAll("#personal-options input:checked")].map((input) => input.value));
});
$("#dismiss-personal").addEventListener("click", () => finishSelection(state.selection.ids));

const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab) {
  tabs.forEach((item) => {
    const active = item === tab;
    item.setAttribute("aria-selected", String(active));
    item.tabIndex = active ? 0 : -1;
    document.getElementById(item.getAttribute("aria-controls")).hidden = !active;
  });
  if (state.data) { renderToday(state.data); renderProfessions(state.data); }
}
tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    let next;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") next = tabs[1 - index];
    if (event.key === "Home") next = tabs[0];
    if (event.key === "End") next = tabs.at(-1);
    if (next) { event.preventDefault(); selectTab(next); next.focus(); }
  });
});
setInterval(() => { if (state.data) renderToday(state.data); }, 60000);

start();
}
if (typeof module !== "undefined") module.exports = { romeDay, todayChanges, readSelection, saveSelection, personalMembers, professionGroups };

