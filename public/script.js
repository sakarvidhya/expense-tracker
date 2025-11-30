// script.js
const apiBase = '/api';
const navHome = document.getElementById('nav-home');
const navCurrent = document.getElementById('nav-current');
const viewHome = document.getElementById('view-home');
const viewCurrent = document.getElementById('view-current');

const yearSelect = document.getElementById('year');
const yearSummary = document.getElementById('year-summary');
const btnYearRefresh = document.getElementById('btn-year-refresh');

const monthPicker = document.getElementById('monthPicker');
const incomeInput = document.getElementById('incomeInput');
const saveIncomeBtn = document.getElementById('saveIncome');
const expForm = document.getElementById('addExpenseForm');
const expDesc = document.getElementById('expDesc');
const expAmt = document.getElementById('expAmt');
const expenseList = document.getElementById('expenseList');
const displayIncome = document.getElementById('displayIncome');
const displayExpenses = document.getElementById('displayExpenses');
const displayBalance = document.getElementById('displayBalance');

const today = new Date();
function formatMonthInput(d){
  const mm = String(d.getMonth()+1).padStart(2,'0');
  return `${d.getFullYear()}-${mm}`;
}
monthPicker.value = formatMonthInput(today);

// navigation
navHome.addEventListener('click', () => { navHome.classList.add('active'); navCurrent.classList.remove('active'); viewHome.classList.remove('hidden'); viewCurrent.classList.add('hidden'); loadYears(); });
navCurrent.addEventListener('click', () => { navCurrent.classList.add('active'); navHome.classList.remove('active'); viewCurrent.classList.remove('hidden'); viewHome.classList.add('hidden'); loadCurrentMonth(); });

function api(path, opts = {}) {
  return fetch(apiBase + path, opts).then(r => {
    if (!r.ok) return r.json().then(j => { throw new Error(j.error || 'API error') });
    return r.json();
  });
}

// Populate year options (range: this year +/- 2)
function loadYears(){
  const currentYear = (new Date()).getFullYear();
  yearSelect.innerHTML = '';
  for(let y = currentYear-2; y <= currentYear+1; y++){
    const opt = document.createElement('option'); opt.value = y; opt.textContent = y;
    if (y === currentYear) opt.selected = true;
    yearSelect.appendChild(opt);
  }
  renderYearSummary(currentYear);
}
btnYearRefresh.addEventListener('click', () => renderYearSummary(parseInt(yearSelect.value)));

async function renderYearSummary(year){
  yearSummary.innerHTML = '<div class="card">Loading...</div>';
  try {
    const data = await api(`/year/${year}/summary`);
    yearSummary.innerHTML = '';
    if(!data.months || data.months.length === 0){
      yearSummary.innerHTML = '<div class="card">No data for this year. Switch to "Current Month" to add data.</div>';
      return;
    }
    data.months.forEach(m => {
      const total = Number(m.total_expenses || 0);
      const paid = Number(m.paid_expenses || 0);
      const balance = (Number(m.income || 0) - total).toFixed(2);
      const card = document.createElement('div'); card.className = 'card month-card';
      card.innerHTML = `<div class="inner">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div><strong>Month ${m.month}</strong></div>
          <div style="font-size:12px;color:var(--muted)">${year}</div>
        </div>
        <div style="margin-top:8px">
          <div>Income: ${Number(m.income||0).toFixed(2)}</div>
          <div>Total: ${total.toFixed(2)} • Paid: ${paid.toFixed(2)}</div>
          <div style="margin-top:8px">Balance: <strong>${balance}</strong></div>
        </div>
      </div>`;
      card.addEventListener('click', ()=> {
        // open current month for that month
        monthPicker.value = `${year}-${String(m.month).padStart(2,'0')}`;
        navCurrent.click();
      });
      yearSummary.appendChild(card);
    });
  } catch (e) {
    yearSummary.innerHTML = `<div class="card">Error: ${e.message}</div>`;
  }
}

// Current month load
async function loadCurrentMonth(){
  const [y,m] = monthPicker.value.split('-').map(Number);
  try {
    const data = await api(`/month/${y}/${m}`);
    incomeInput.value = data.income || 0;
    displayIncome.textContent = (data.income||0).toFixed(2);
    renderExpenses(data.expenses || []);
  } catch (e) {
    console.error(e);
  }
}

saveIncomeBtn.addEventListener('click', async () => {
  const [y,m] = monthPicker.value.split('-').map(Number);
  const income = parseFloat(incomeInput.value) || 0;
  try {
    await api(`/month/${y}/${m}/income`, {
      method: 'PUT',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ income })
    });
    displayIncome.textContent = income.toFixed(2);
    loadCurrentMonth();
  } catch (e) {
    alert('Error saving income: ' + e.message);
  }
});

expForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const desc = expDesc.value.trim();
  const amount = parseFloat(expAmt.value) || 0;
  if (!desc || amount <= 0) return;
  const [y,m] = monthPicker.value.split('-').map(Number);
  try {
    await api(`/month/${y}/${m}/expense`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ description: desc, amount })
    });
    expDesc.value=''; expAmt.value='';
    loadCurrentMonth();
  } catch (e) { alert('Error adding expense: ' + e.message); }
});

function renderExpenses(expenses){
  expenseList.innerHTML = '';
  let total = 0;
  expenses.forEach(exp => {
    total += Number(exp.amount || 0);
    const li = document.createElement('li');
    li.className = 'expense-item' + (exp.paid ? ' paid' : '');
    li.innerHTML = `<div style="display:flex;gap:10px;align-items:center">
      <input type="checkbox" data-id="${exp.id}" ${exp.paid? 'checked':''} />
      <div>
        <div style="font-weight:600">${exp.description}</div>
        <div style="font-size:12px;color:var(--muted)">${Number(exp.amount).toFixed(2)}</div>
      </div>
    </div>
    <div>
      <button data-delete="${exp.id}" style="background:transparent;border:none;color:var(--muted);cursor:pointer">Delete</button>
    </div>`;
    expenseList.appendChild(li);
  });
  displayExpenses.textContent = total.toFixed(2);
  const income = parseFloat(displayIncome.textContent) || 0;
  displayBalance.textContent = (income - total).toFixed(2);

  // attach listeners
  expenseList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', async e => {
      const id = e.target.getAttribute('data-id');
      try {
        await api(`/expense/${id}/toggle`, { method: 'PUT' });
        loadCurrentMonth();
      } catch (err) { console.error(err); }
    });
  });
  expenseList.querySelectorAll('button[data-delete]').forEach(btn=>{
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-delete');
      if(!confirm('Delete this expense?')) return;
      try {
        await api(`/expense/${id}`, { method: 'DELETE' });
        loadCurrentMonth();
      } catch (err) { alert('Delete error: '+ err.message) }
    });
  });
}

// initial load
loadYears();
loadCurrentMonth();
