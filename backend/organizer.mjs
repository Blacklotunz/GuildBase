export function organizerPage() {
  return `<!doctype html>
<html lang="it">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Organizzatore · GuildBase</title>
<style>
[hidden]{display:none!important}
body{font:16px system-ui;background:#101612;color:#f2f5ed;max-width:720px;margin:32px auto;padding:20px}
input,select,button,textarea{font:inherit;box-sizing:border-box;padding:12px;width:100%;margin:8px 0}
button{cursor:pointer}label{display:block}fieldset{margin:24px 0}
.checks{max-height:240px;overflow:auto}.checks label{padding:8px}.checks input{width:auto;margin-right:10px}
#credential{min-height:100px}p{line-height:1.6}
</style>
<h1>Organizzatore GuildBase</h1>
<form id="login">
  <label>Chiave privata organizzatore<input id="organizer-key" type="password" autocomplete="off" required></label>
  <p>La chiave resta in memoria fino alla chiusura o al ricaricamento della pagina.</p>
  <button>Accedi</button>
</form>
<section id="management" hidden>
  <button id="logout">Esci</button>
  <p>Associa solo personaggi confermati. Consegna ogni codice di invito privatamente al partecipante.</p>
  <fieldset><legend>Nuovo partecipante</legend>
    <form id="invite">
      <label>Nickname pubblico<input name="nickname" maxlength="40" required></label>
      <div class="checks" id="characters"></div>
      <button>Crea invito</button>
    </form>
  </fieldset>
  <fieldset><legend>Partecipante esistente</legend>
    <label>Partecipante<select id="participant"></select></label>
    <button id="rotate">Recupera accesso: genera un nuovo invito</button>
    <p>Il nuovo codice revoca il precedente su tutti i dispositivi e mantiene prenotazioni e identità.</p>
    <label>ID personaggi associati, separati da virgola<input id="association-ids"></label>
    <button id="associate">Aggiorna associazioni</button>
    <button id="revoke">Revoca partecipante</button>
    <p>Rimuovere un’associazione elimina le sue prenotazioni e conferme manuali.</p>
  </fieldset>
  <fieldset><legend>Correggi una prenotazione futura</legend>
    <label>Orario (esempio 2026-12-01/21:00)<input id="slot"></label>
    <button id="release">Libera il posto del partecipante selezionato</button>
  </fieldset>
  <label id="private" hidden>Codice privato · non pubblicarlo<textarea id="credential" readonly></textarea></label>
</section>
<p id="status" role="status"></p>
<script>
const $ = selector => document.querySelector(selector);
let organizerKey = '';
let associations = [];
let sessionEpoch = 0;

function logout() {
  sessionEpoch++;
  organizerKey = '';
  associations = [];
  $('#organizer-key').value = '';
  $('#credential').value = '';
  $('#private').hidden = true;
  $('#characters').replaceChildren();
  $('#participant').replaceChildren();
  $('#association-ids').value = '';
  $('#slot').value = '';
  $('#invite').reset();
  $('#management').hidden = true;
  $('#login').hidden = false;
}

async function call(path, body) {
  const epoch = sessionEpoch;
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    credentials: 'omit',
    cache: 'no-store',
    headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + organizerKey},
    ...(body ? {body: JSON.stringify(body)} : {})
  });
  const data = await response.json();
  if (epoch !== sessionEpoch) throw Error('Sessione terminata. Accedi nuovamente.');
  if (!response.ok) {
    if (response.status === 401) logout();
    throw Error(data.error || 'Operazione non riuscita');
  }
  return data;
}

function select() {
  $('#association-ids').value = associations
    .filter(item => item.participant_id === $('#participant').value)
    .map(item => item.character_id).join(',');
}

async function refresh() {
  const data = await call('/admin/participants');
  const selected = $('#participant').value;
  associations = data.associations;
  $('#participant').replaceChildren(...data.participants.map(participant => {
    const option = document.createElement('option');
    option.value = participant.id;
    option.textContent = participant.nickname;
    return option;
  }));
  if (data.participants.some(participant => participant.id === selected)) {
    $('#participant').value = selected;
  }
  select();
}

async function loadRoster() {
  const data = await call('/admin/roster');
  $('#characters').replaceChildren(...data.members.map(member => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = member.id;
    label.append(input, document.createTextNode(member.name + ' · ID ' + member.id));
    return label;
  }));
}

async function action(path, body) {
  $('#status').textContent = 'Operazione in corso…';
  $('#private').hidden = true;
  $('#credential').value = '';
  try {
    const data = await call(path, body);
    if (data.credential) {
      $('#credential').value = data.credential;
      $('#private').hidden = false;
    }
    $('#status').textContent = 'Operazione completata.';
    await refresh();
  } catch (error) {
    $('#status').textContent = error.message;
  }
}

$('#login').onsubmit = async event => {
  event.preventDefault();
  organizerKey = $('#organizer-key').value.trim();
  $('#organizer-key').value = '';
  $('#login button').disabled = true;
  try {
    await refresh();
    await loadRoster();
    $('#login').hidden = true;
    $('#management').hidden = false;
    $('#status').textContent = 'Accesso effettuato.';
  } catch (error) {
    logout();
    $('#status').textContent = error.message;
  } finally {
    $('#login button').disabled = false;
  }
};
$('#logout').onclick = () => {
  logout();
  $('#status').textContent = 'Sessione terminata.';
};
$('#invite').onsubmit = event => {
  event.preventDefault();
  action('/admin/participants', {
    nickname: new FormData(event.target).get('nickname'),
    character_ids: [...document.querySelectorAll('#characters input:checked')].map(input => input.value)
  });
};
$('#participant').onchange = select;
$('#rotate').onclick = () => action('/admin/rotate', {participant_id: $('#participant').value});
$('#associate').onclick = () => action('/admin/characters', {
  participant_id: $('#participant').value,
  character_ids: $('#association-ids').value.split(',').map(value => value.trim()).filter(Boolean)
});
$('#revoke').onclick = () => {
  const id = $('#participant').value;
  if (id && confirm('Revocare il partecipante selezionato? I suoi inviti, gruppi, posti e conferme saranno rimossi.')) {
    action('/admin/revoke', {participant_id: id});
  }
};
$('#release').onclick = () => action('/admin/correct', {
  slot: $('#slot').value,
  participant_id: $('#participant').value,
  request_id: crypto.randomUUID()
});
</script>
</html>`;
}
