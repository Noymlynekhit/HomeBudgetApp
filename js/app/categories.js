// ניהול קטגוריות
// חלק מהאפליקציה: נטען כסקריפט רגיל, במשותף עם שאר הקבצים ב-js/app (אותו scope גלובלי), לפי הסדר ב-index.html.
// ---------- Categories manager ----------
function renderCategoriesManager() {
  const listDiv = $('categoriesListManager');
  const targetSelect = $('targetMainCategorySelect');
  const prevTarget = targetSelect.value;
  listDiv.innerHTML = '';
  targetSelect.innerHTML = '';
  const cats = houseConfig.categories || DEFAULT_CATEGORIES;

  Object.keys(cats).forEach((mainCat, i) => {
    const opt = document.createElement('option');
    opt.value = mainCat; opt.textContent = mainCat;
    targetSelect.appendChild(opt);

    const subsHtml = (cats[mainCat] || []).map((sub, j) => `
      <div class="flex items-center justify-between bg-white px-2 py-1 rounded-md border mb-1">
        <span class="font-medium text-slate-700">${esc(sub)}</span>
        <div class="flex gap-1">
          <button onclick="editSubCategory(${i}, ${j})" aria-label="ערוך" class="text-indigo-600 px-1"><i class="fa-solid fa-pen"></i></button>
          <button onclick="deleteSubCategory(${i}, ${j})" aria-label="מחק" class="text-rose-500 px-1"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>`).join('');

    const card = document.createElement('div');
    card.className = "bg-slate-50 p-3 rounded-2xl border text-xs space-y-2";
    card.innerHTML = `
      <div class="flex justify-between items-center font-bold text-slate-800 border-b pb-1">
        <span>${CATEGORY_ICONS[mainCat] || '📁'} ${esc(mainCat)}</span>
        <div class="flex gap-1">
          <button onclick="editMainCategory(${i})" aria-label="ערוך" class="text-indigo-600 px-1"><i class="fa-solid fa-pen"></i></button>
          <button onclick="deleteMainCategory(${i})" aria-label="מחק" class="text-rose-500 px-1"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
      <div class="space-y-1 mt-1">${subsHtml}</div>`;
    listDiv.appendChild(card);
  });
  if (prevTarget && cats[prevTarget]) targetSelect.value = prevTarget;
}

const catsNow = () => houseConfig.categories || DEFAULT_CATEGORIES;
const cloneCats = () => JSON.parse(JSON.stringify(catsNow()));

async function addCustomMainCategory() {
  const input = $('newMainCategoryInput');
  const val = input.value.trim();
  if (!val) return;
  const cats = cloneCats();
  if (cats[val]) { toast("קטגוריה זו כבר קיימת.", 'error'); return; }
  cats[val] = ["אחר"];
  if (await updateHouse({ categories: cats })) { input.value = ''; houseConfig.categories = cats; renderCategoriesManager(); }
}

async function addCustomSubCategory() {
  const mainCat = $('targetMainCategorySelect').value;
  const input = $('newSubCategoryInput');
  const val = input.value.trim();
  if (!mainCat || !val) return;
  const cats = cloneCats();
  if (!cats[mainCat]) cats[mainCat] = [];
  if (cats[mainCat].includes(val)) { toast("תת-קטגוריה זו כבר קיימת.", 'error'); return; }
  cats[mainCat].push(val);
  if (await updateHouse({ categories: cats })) { input.value = ''; houseConfig.categories = cats; renderCategoriesManager(); }
}

// שינוי שם מעדכן גם תנועות קיימות, תקרות וצפי חודשי כדי שלא יתנתקו מהקטגוריה
async function editMainCategory(i) {
  const oldName = Object.keys(catsNow())[i];
  const res = await askForm({ title: 'שינוי שם קטגוריה', fields: [{ id: 'name', label: 'שם חדש', value: oldName }] });
  const newName = res && res.name;
  if (!newName || newName === oldName) return;
  if (catsNow()[newName]) { toast("שם זה כבר קיים.", 'error'); return; }

  const cats = Object.fromEntries(Object.entries(catsNow()).map(([k, v]) => [k === oldName ? newName : k, v]));
  const caps = {};
  Object.entries(houseConfig.caps || {}).forEach(([k, v]) => {
    caps[k.startsWith(`${oldName} > `) ? `${newName} > ${k.slice(oldName.length + 3)}` : k] = v;
  });
  const plans = JSON.parse(JSON.stringify(houseConfig.monthlyPlans || {}));
  Object.values(plans).forEach(p => {
    if (p.categoryBudgets && p.categoryBudgets[oldName] !== undefined) {
      p.categoryBudgets[newName] = p.categoryBudgets[oldName];
      delete p.categoryBudgets[oldName];
    }
    if (p.subCaps) {
      Object.keys(p.subCaps).forEach(k => {
        if (k.startsWith(`${oldName} > `)) { p.subCaps[`${newName} > ${k.slice(oldName.length + 3)}`] = p.subCaps[k]; delete p.subCaps[k]; }
      });
    }
    if (p.manualCats) p.manualCats = p.manualCats.map(c => c === oldName ? newName : c);
  });
  if (!(await updateHouse({ categories: cats, caps, monthlyPlans: plans }))) return;
  await migrateTransactions(t => t.type === 'expense' && t.mainCategory === oldName, { mainCategory: newName });
  renderCategoriesManager();
}

async function deleteMainCategory(i) {
  const name = Object.keys(catsNow())[i];
  const used = transactions.filter(t => t.type === 'expense' && t.mainCategory === name).length;
  const extra = used ? `\nיש ${used} תנועות בקטגוריה זו. הן יישארו, אך לא יופיעו בצפי.` : '';
  if (!confirm(`למחוק את הקטגוריה "${name}"?${extra}`)) return;
  const cats = cloneCats();
  delete cats[name];
  if (await updateHouse({ categories: cats })) renderCategoriesManager();
}

async function editSubCategory(i, j) {
  const main = Object.keys(catsNow())[i];
  const oldSub = catsNow()[main][j];
  const res = await askForm({ title: 'שינוי שם תת-קטגוריה', fields: [{ id: 'name', label: 'שם חדש', value: oldSub }] });
  const newSub = res && res.name;
  if (!newSub || newSub === oldSub) return;
  if (catsNow()[main].includes(newSub)) { toast("שם זה כבר קיים בקטגוריה.", 'error'); return; }
  const cats = cloneCats();
  cats[main][j] = newSub;
  const caps = { ...(houseConfig.caps || {}) };
  const oldKey = `${main} > ${oldSub}`;
  if (caps[oldKey] !== undefined) { caps[`${main} > ${newSub}`] = caps[oldKey]; delete caps[oldKey]; }
  const plans = JSON.parse(JSON.stringify(houseConfig.monthlyPlans || {}));
  Object.values(plans).forEach(p => {
    if (p.subCaps && p.subCaps[oldKey] !== undefined) { p.subCaps[`${main} > ${newSub}`] = p.subCaps[oldKey]; delete p.subCaps[oldKey]; }
  });
  if (!(await updateHouse({ categories: cats, caps, monthlyPlans: plans }))) return;
  await migrateTransactions(t => t.type === 'expense' && t.mainCategory === main && t.subCategory === oldSub, { subCategory: newSub });
  renderCategoriesManager();
}

async function deleteSubCategory(i, j) {
  const main = Object.keys(catsNow())[i];
  const cats = cloneCats();
  if (cats[main].length <= 1) { toast("חייבת להישאר לפחות תת-קטגוריה אחת.", 'error'); return; }
  if (!confirm(`למחוק את "${cats[main][j]}"?`)) return;
  cats[main].splice(j, 1);
  if (await updateHouse({ categories: cats })) renderCategoriesManager();
}

async function migrateTransactions(predicate, patch) {
  const affected = transactions.filter(predicate);
  try {
    await Promise.all(affected.map(t => window.updateDoc(window.doc(window.db, "house_transactions", t.id), patch)));
    if (affected.length) toast(`עודכנו ${affected.length} תנועות קיימות`);
  } catch (e) { console.error(e); toast('עדכון חלק מהתנועות נכשל.', 'error'); }
}
