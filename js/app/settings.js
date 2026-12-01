// הגדרות
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Settings ----------
function openSettingsModal() {
  $('settingsAccountEmail').textContent = (currentUser && currentUser.email) || '';
  renderMembers();
  $('settingsCycleDayInput').value = houseConfig.cycleStartDay || 10;
  $('settingsDisplayNameInput').value = houseConfig.displayName || '';
  const myProfile = (houseConfig.memberProfiles || []).find(x => (x.email || '').toLowerCase() === myEmail());
  $('settingsMyNameInput').value = (myProfile && myProfile.name) || '';
  $('settingsGeminiKeyInput').value = localStorage.getItem(GEMINI_KEY_STORAGE) || '';
  show('settingsModal');
}
function closeSettingsModal() { hide('settingsModal'); }

function getMembers() {
  if (Array.isArray(houseConfig.memberEmails) && houseConfig.memberEmails.length) return houseConfig.memberEmails;
  return houseConfig.email ? [String(houseConfig.email).toLowerCase()] : [];
}

function renderMembers() {
  const me = (currentUser && currentUser.email || '').toLowerCase();
  $('membersList').innerHTML = getMembers().map((m, i) => `
    <div class="flex justify-between items-center bg-white border rounded-lg px-2.5 py-1.5">
      <span dir="ltr" class="font-mono text-[11px] text-slate-700">${esc(m)}</span>
      ${m === me ? '<span class="text-[10px] text-slate-400">אתם</span>' : `<button type="button" onclick="removeMember(${i})" aria-label="הסר גישה" class="text-rose-500 px-1"><i class="fa-regular fa-trash-can"></i></button>`}
    </div>`).join('');
}

async function addMember() {
  const v = $('newMemberInput').value.trim().toLowerCase();
  if (!isEmail(v)) { toast("נא להזין כתובת מייל תקינה.", 'error'); return; }
  const list = getMembers();
  if (list.includes(v)) { toast("המייל כבר ברשימה.", 'error'); return; }
  const next = [...list, v];
  if (await updateHouse({ memberEmails: next })) {
    houseConfig.memberEmails = next;
    $('newMemberInput').value = '';
    renderMembers();
    toast("נוסף. יש להירשם עם המייל הזה ולהזין את שם הבית.");
  }
}

async function removeMember(i) {
  const list = [...getMembers()];
  if (!confirm(`להסיר את הגישה של ${list[i]}?`)) return;
  list.splice(i, 1);
  if (await updateHouse({ memberEmails: list })) { houseConfig.memberEmails = list; renderMembers(); }
}

async function saveHouseSettings() {
  const cycleStartDay = parseInt($('settingsCycleDayInput').value) || 10;
  const key = $('settingsGeminiKeyInput').value.trim();
  if (key) localStorage.setItem(GEMINI_KEY_STORAGE, key); else localStorage.removeItem(GEMINI_KEY_STORAGE);
  const displayName = $('settingsDisplayNameInput').value.trim().slice(0, 30);
  const myName = $('settingsMyNameInput').value.trim().slice(0, 20);
  const profiles = (houseConfig.memberProfiles || []).filter(x => (x.email || '').toLowerCase() !== myEmail());
  if (myName) profiles.push({ email: myEmail(), name: myName });
  if (!(await updateHouse({ cycleStartDay, displayName, memberProfiles: profiles }))) return;
  houseConfig.memberProfiles = profiles;
  closeSettingsModal();
  houseConfig.cycleStartDay = cycleStartDay;
  houseConfig.displayName = displayName;
  updateGreeting();
  setDefaultCycleMonth(true);
  loadCurrentMonthData();
  toast("ההגדרות עודכנו בהצלחה");
}
