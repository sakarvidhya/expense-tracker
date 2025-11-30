// server.js
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bodyParser = require('body-parser');
const app = express();
const PORT = process.env.PORT || 3000;

// Serve index.html for root path
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});


app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// DB (file-based)
const db = new sqlite3.Database('./data.db');

// Init tables
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS months (
    id INTEGER PRIMARY KEY,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL,
    income REAL DEFAULT 0,
    UNIQUE(year, month)
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY,
    month_id INTEGER NOT NULL,
    description TEXT,
    amount REAL NOT NULL,
    paid INTEGER DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(month_id) REFERENCES months(id) ON DELETE CASCADE
  )`);
});

// Helpers
function ensureMonth(year, month, cb) {
  db.get(`SELECT id FROM months WHERE year=? AND month=?`, [year, month], (err, row) => {
    if (err) return cb(err);
    if (row) return cb(null, row.id);
    db.run(`INSERT INTO months (year, month, income) VALUES (?,?,0)`, [year, month], function(err2) {
      if (err2) return cb(err2);
      cb(null, this.lastID);
    });
  });
}

// API routes

// Get monthly data (income + expenses) by year+month
app.get('/api/month/:year/:month', (req, res) => {
  const year = parseInt(req.params.year), month = parseInt(req.params.month);
  ensureMonth(year, month, (err, monthId) => {
    if (err) return res.status(500).json({ error: err.message });
    db.get(`SELECT income FROM months WHERE id = ?`, [monthId], (err2, mrow) => {
      if (err2) return res.status(500).json({ error: err2.message });
      db.all(`SELECT id, description, amount, paid FROM expenses WHERE month_id = ? ORDER BY created_at DESC`, [monthId], (err3, expenses) => {
        if (err3) return res.status(500).json({ error: err3.message });
        res.json({ year, month, income: mrow ? mrow.income : 0, expenses });
      });
    });
  });
});

// Update income for month
app.put('/api/month/:year/:month/income', (req, res) => {
  const year = parseInt(req.params.year), month = parseInt(req.params.month);
  const income = parseFloat(req.body.income) || 0;
  ensureMonth(year, month, (err, monthId) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(`UPDATE months SET income = ? WHERE id = ?`, [income, monthId], function(err2) {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ success: true, income });
    });
  });
});

// Add expense
app.post('/api/month/:year/:month/expense', (req, res) => {
  const year = parseInt(req.params.year), month = parseInt(req.params.month);
  const { description = 'Expense', amount = 0 } = req.body;
  ensureMonth(year, month, (err, monthId) => {
    if (err) return res.status(500).json({ error: err.message });
    db.run(`INSERT INTO expenses (month_id, description, amount, paid) VALUES (?,?,?,0)`, [monthId, description, amount], function(err2) {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ id: this.lastID, description, amount: parseFloat(amount), paid: 0 });
    });
  });
});

// Toggle paid/unpaid for expense
app.put('/api/expense/:id/toggle', (req, res) => {
  const id = parseInt(req.params.id);
  db.get(`SELECT paid FROM expenses WHERE id = ?`, [id], (err, row) => {
    if (err || !row) return res.status(404).json({ error: 'Not found' });
    const newPaid = row.paid ? 0 : 1;
    db.run(`UPDATE expenses SET paid = ? WHERE id = ?`, [newPaid, id], function(err2) {
      if (err2) return res.status(500).json({ error: err2.message });
      res.json({ id, paid: newPaid });
    });
  });
});

// Delete an expense
app.delete('/api/expense/:id', (req, res) => {
  const id = parseInt(req.params.id);
  db.run(`DELETE FROM expenses WHERE id = ?`, [id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// Yearly summary (aggregate by month)
app.get('/api/year/:year/summary', (req, res) => {
  const year = parseInt(req.params.year);
  db.all(`SELECT m.month, m.income,
             IFNULL(SUM(e.amount),0) AS total_expenses,
             IFNULL(SUM(CASE WHEN e.paid=1 THEN e.amount END),0) AS paid_expenses
           FROM months m
           LEFT JOIN expenses e ON e.month_id = m.id
           WHERE m.year = ?
           GROUP BY m.month
           ORDER BY m.month`, [year], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ year, months: rows });
  });
});

// Seed some sample data endpoint (for development/demo)
app.post('/api/seed', (req, res) => {
  const samples = [
    { year: 2025, month: 10, income: 2500, expenses: [{desc:'Rent',amt:800,paid:1},{desc:'Groceries',amt:300,paid:0},{desc:'Phone',amt:40,paid:1}] },
    { year: 2025, month: 11, income: 2600, expenses: [{desc:'Rent',amt:820,paid:0},{desc:'Electric',amt:60,paid:0}] }
  ];
  let tasks = [];
  samples.forEach(s => {
    tasks.push(new Promise((resolve, reject) => {
      ensureMonth(s.year, s.month, (err, monthId) => {
        if (err) return reject(err);
        db.run(`UPDATE months SET income=? WHERE id=?`, [s.income, monthId], (err2) => {
          if (err2) return reject(err2);
          let insTasks = s.expenses.map(ex => new Promise((r2, rej2) => {
            db.run(`INSERT INTO expenses (month_id, description, amount, paid) VALUES (?,?,?,?)`, [monthId, ex.desc, ex.amt, ex.paid], (err3) => {
              if (err3) rej2(err3); else r2();
            });
          }));
          Promise.all(insTasks).then(() => resolve()).catch(reject);
        });
      });
    }));
  });
  Promise.all(tasks).then(() => res.json({ seeded: true })).catch(e => res.status(500).json({ error: e.message }));
});



app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
