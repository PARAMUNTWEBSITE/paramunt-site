const express = require('express');
const multer = require('multer');
const Database = require('better-sqlite3');
const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure uploads folder exists
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}

// Multer configuration for file uploads (images & videos)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + '_' + file.originalname;
    cb(null, uniqueName);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 } // 25 MB limit
});

// Initialize SQLite database
const db = new Database(path.join(__dirname, 'enquiries.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS enquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    email TEXT,
    phone TEXT,
    address TEXT,
    contact_method TEXT,
    brief_description TEXT,
    details TEXT,
    photo_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    rating INTEGER,
    title TEXT,
    review_text TEXT,
    approved BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadDir));

// Email configuration (using Gmail)
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

// Contact form API
app.post('/api/contact', upload.single('photo'), (req, res) => {
  try {
    const { name, email, phone, address, contact_method, brief_description, details } = req.body;

    if (!name || !email || !details) {
      return res.status(400).json({ success: false, error: 'Name, email and description are required' });
    }

    let photo_url = null;
    if (req.file) {
      photo_url = `/uploads/${req.file.filename}`;
    }

    // Save to database
    db.prepare(`
      INSERT INTO enquiries (name, email, phone, address, contact_method, brief_description, details, photo_url)
      VALUES (?,?,?,?,?,?,?,?)
    `).run(name, email, phone, address, contact_method, brief_description, details, photo_url);

    // Send email notification
    const mailOptions = {
      from: process.env.EMAIL_USER,
      to: process.env.EMAIL_USER,
      subject: 'New Enquiry from PARAMUNT Website',
      html: `
        <h3>New Enquiry</h3>
        <p><strong>Name:</strong> ${name}</p>
        <p><strong>Email:</strong> ${email}</p>
        <p><strong>Phone:</strong> ${phone || 'N/A'}</p>
        <p><strong>Address:</strong> ${address || 'N/A'}</p>
        <p><strong>Preferred Contact:</strong> ${contact_method || 'N/A'}</p>
        <p><strong>Brief Description:</strong> ${brief_description || 'N/A'}</p>
        <p><strong>Details:</strong> ${details}</p>
        ${photo_url ? `<p><strong>File:</strong> <a href="${photo_url}">View file</a></p>` : ''}
      `
    };

    transporter.sendMail(mailOptions)
      .catch(err => console.error('Email error:', err));

    res.json({ success: true, message: 'Enquiry received' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'Server error' });
  }
});

// Reviews API
app.post('/api/reviews', (req, res) => {
  const { name, rating, title, review_text } = req.body;
  if (!name || !review_text) {
    return res.status(400).json({ success: false, error: 'Name and review text are required' });
  }
  db.prepare(`
    INSERT INTO reviews (name, rating, title, review_text, approved)
    VALUES (?,?,?,?,0)
  `).run(name, rating || 5, title, review_text);
  res.json({ success: true, message: 'Review submitted! It will appear once approved.' });
});

app.get('/api/reviews/approved', (req, res) => {
  const rows = db.prepare('SELECT * FROM reviews WHERE approved = 1 ORDER BY created_at DESC').all();
  res.json(rows);
});

app.get('/api/reviews/all', (req, res) => {
  const rows = db.prepare('SELECT * FROM reviews ORDER BY created_at DESC').all();
  res.json(rows);
});

app.get('/api/enquiries', (req, res) => {
  const rows = db.prepare('SELECT * FROM enquiries ORDER BY created_at DESC').all();
  res.json(rows);
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});