require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const pool = require("./db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { sendMail } = require("./mailer");

const app = express();

app.use(cors());
app.use(express.json());

const uploadsRoot = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsRoot)) {
  fs.mkdirSync(uploadsRoot, { recursive: true });
}

/** Если миграцию не гоняли вручную — создаём недостающие таблицы при старте. */
async function ensureStoreNotificationsSchema() {
  try {
    await pool.query(
      `ALTER TABLE stores ADD COLUMN IF NOT EXISTS contact_email VARCHAR(255)`
    );
    await pool.query(`
      CREATE TABLE IF NOT EXISTS request_attachments (
        id SERIAL PRIMARY KEY,
        request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
        stored_filename VARCHAR(255) NOT NULL,
        original_filename VARCHAR(255) NOT NULL,
        mime_type VARCHAR(127),
        byte_size INTEGER,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS store_notifications (
        id SERIAL PRIMARY KEY,
        store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
        request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        body TEXT,
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_store_notifications_store_unread
      ON store_notifications(store_id, is_read, id DESC)
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS support_notifications (
        id SERIAL PRIMARY KEY,
        request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        body TEXT,
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_support_notifications_unread
      ON support_notifications(is_read, id DESC)
    `);
    console.log(
      "[db] Схема: вложения, уведомления магазина и поддержки проверены/созданы."
    );
  } catch (e) {
    console.error(
      "[db] Не удалось применить схему таблиц уведомлений/вложений:",
      e.message
    );
  }
}

async function insertSupportNotification(requestId, title, body) {
  try {
    await pool.query(
      `INSERT INTO support_notifications (request_id, title, body) VALUES ($1, $2, $3)`,
      [requestId, title, String(body || "").slice(0, 2000)]
    );
  } catch (e) {
    console.error("[support_notifications]", e.message);
  }
}

const uploadFiles = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsRoot),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || "");
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const name = file.originalname || "";
    const mime = file.mimetype || "";
    const extOk = /\.(jpg|jpeg|png|gif|webp|pdf)$/i.test(name);
    const mimeOk = mime.startsWith("image/") || mime === "application/pdf";
    if (extOk || mimeOk) cb(null, true);
    else cb(new Error("Допускаются только изображения и файлы PDF"));
  },
});

function authPayloadFromQueryOrHeader(req) {
  const authHeader = req.headers.authorization || "";
  let token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token && req.query.token) token = String(req.query.token);
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

    if (!token) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = payload;
    next();
  } catch (error) {
    return res.status(401).json({ message: "Invalid token" });
  }
}

app.get("/", (req, res) => {
  res.json({ message: "Backend is running" });
});

app.get("/health", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json({ ok: true, dbTime: result.rows[0].now });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post("/auth/login", async (req, res) => {
  try {
    const { storeName, password } = req.body;

    if (!storeName || !password) {
      return res.status(400).json({ message: "storeName and password are required" });
    }

    // 1) Support login from .env
    if (
      storeName === process.env.SUPPORT_LOGIN &&
      password === process.env.SUPPORT_PASSWORD
    ) {
      const token = jwt.sign(
        { role: "support", storeId: null, storeName: "Support" },
        process.env.JWT_SECRET,
        { expiresIn: "12h" }
      );

      return res.json({
        message: "Login successful",
        token,
        user: {
          role: "support",
          name: "Support",
        },
      });
    }

    // 2) Store login from DB
    const storeResult = await pool.query(
      "SELECT id, name, password_hash, is_active FROM stores WHERE name = $1 LIMIT 1",
      [storeName]
    );

    if (storeResult.rows.length === 0) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const store = storeResult.rows[0];

    if (!store.is_active) {
      return res.status(403).json({ message: "Store is inactive" });
    }

    const isMatch = await bcrypt.compare(password, store.password_hash);

    if (!isMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign(
      { role: "store", storeId: store.id, storeName: store.name },
      process.env.JWT_SECRET,
      { expiresIn: "12h" }
    );

    return res.json({
      message: "Login successful",
      token,
      user: {
        role: "store",
        name: store.name,
        storeId: store.id,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.get("/requests", requireAuth, async (req, res) => {
    try {
      let result;
      if (req.user.role === "support") {
        result = await pool.query(
          `SELECT r.id, r.store_id, s.name AS store_name, r.title, r.category, r.priority, r.status, r.created_at, r.updated_at
           FROM requests r
           JOIN stores s ON s.id = r.store_id
           ORDER BY r.id DESC`
        );
      } else {
        result = await pool.query(
          `SELECT r.id, r.store_id, s.name AS store_name, r.title, r.category, r.priority, r.status, r.created_at, r.updated_at
           FROM requests r
           JOIN stores s ON s.id = r.store_id
           WHERE r.store_id = $1
           ORDER BY r.id DESC`,
          [req.user.storeId]
        );
      }
      res.json(result.rows);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.post("/requests", requireAuth, async (req, res) => {
    try {
      const { storeId, title, description, category, priority } = req.body;
  
      if (!title || !description || !category) {
        return res.status(400).json({ message: "title, description, category are required" });
      }

      const requestStoreId =
        req.user.role === "support" ? Number(storeId) : Number(req.user.storeId);

      if (!requestStoreId) {
        return res.status(400).json({ message: "storeId is required" });
      }
  
      const result = await pool.query(
        `INSERT INTO requests (store_id, title, description, category, priority, status)
         VALUES ($1, $2, $3, $4, $5, 'new')
         RETURNING id, store_id, title, category, priority, status, created_at`,
        [requestStoreId, title, description, category, priority || "medium"]
      );

      const created = result.rows[0];
      if (req.user.role === "store") {
        const threadTitle =
          String(title || "").replace(/\r?\n/g, " ").trim() || "Обращение";
        await insertSupportNotification(
          created.id,
          `Новая заявка «${threadTitle}»`,
          String(description || "").slice(0, 500)
        );
      }

      res.status(201).json(created);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.patch("/requests/:id/status", requireAuth, async (req, res) => {
    try {
      if (req.user.role !== "support") {
        return res.status(403).json({ message: "Only support can change status" });
      }

      const requestId = Number(req.params.id);
      const { status } = req.body;
  
      if (!status) {
        return res.status(400).json({ message: "status is required" });
      }
  
      const currentResult = await pool.query(
        "SELECT id, status FROM requests WHERE id = $1",
        [requestId]
      );
  
      if (currentResult.rows.length === 0) {
        return res.status(404).json({ message: "Request not found" });
      }
  
      const oldStatus = currentResult.rows[0].status;
  
      const updateResult = await pool.query(
        `UPDATE requests
         SET status = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, store_id, title, category, priority, status, created_at, updated_at`,
        [status, requestId]
      );
  
      await pool.query(
        `INSERT INTO status_history (request_id, old_status, new_status, changed_by)
         VALUES ($1, $2, $3, $4)`,
        [requestId, oldStatus, status, "support"]
      );
  
      res.json(updateResult.rows[0]);
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

  app.get("/requests/:id", requireAuth, async (req, res) => {
    try {
      const requestId = Number(req.params.id);
  
      const requestResult = await pool.query(
        `SELECT id, store_id, title, description, category, priority, status, created_at, updated_at
         FROM requests
         WHERE id = $1`,
        [requestId]
      );
  
      if (requestResult.rows.length === 0) {
        return res.status(404).json({ message: "Request not found" });
      }

      const requestRow = requestResult.rows[0];
      if (req.user.role !== "support" && Number(req.user.storeId) !== Number(requestRow.store_id)) {
        return res.status(403).json({ message: "Access denied" });
      }
  
      const commentsResult = await pool.query(
        `SELECT id, request_id, author_type, text, created_at
         FROM comments
         WHERE request_id = $1
         ORDER BY id ASC`,
        [requestId]
      );
  
      const historyResult = await pool.query(
        `SELECT id, request_id, old_status, new_status, changed_by, changed_at
         FROM status_history
         WHERE request_id = $1
         ORDER BY id ASC`,
        [requestId]
      );

      let attachmentsRows = [];
      try {
        const attachmentsResult = await pool.query(
          `SELECT id, original_filename, mime_type, byte_size, created_at
           FROM request_attachments
           WHERE request_id = $1
           ORDER BY id ASC`,
          [requestId]
        );
        attachmentsRows = attachmentsResult.rows;
      } catch (e) {
        console.warn("[requests/:id] request_attachments:", e.message);
      }
  
      res.json({
        request: requestRow,
        comments: commentsResult.rows,
        statusHistory: historyResult.rows,
        attachments: attachmentsRows,
      });
    } catch (error) {
      res.status(500).json({ message: error.message });
    }
  });

const PORT = process.env.PORT || 5000;

app.delete("/requests/:id", requireAuth, async (req, res) => {
  try {
    if (req.user.role !== "support") {
      return res.status(403).json({ message: "Only support can delete requests" });
    }

    const requestId = Number(req.params.id);

    const existing = await pool.query("SELECT id FROM requests WHERE id = $1", [requestId]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ message: "Request not found" });
    }

    try {
      const attRows = await pool.query(
        "SELECT stored_filename FROM request_attachments WHERE request_id = $1",
        [requestId]
      );
      for (const row of attRows.rows) {
        const fp = path.join(uploadsRoot, row.stored_filename);
        try {
          fs.unlinkSync(fp);
        } catch {
          /* ignore missing file */
        }
      }
    } catch {
      /* нет таблицы request_attachments — удаляем только заявку */
    }

    await pool.query("DELETE FROM requests WHERE id = $1", [requestId]);

    return res.json({ message: "Request deleted" });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.post("/requests/:id/comments", requireAuth, async (req, res) => {
  try {
    const requestId = Number(req.params.id);
    const { text } = req.body;

    if (!text) {
      return res.status(400).json({ message: "text is required" });
    }

    const requestCheck = await pool.query(
      "SELECT id, store_id FROM requests WHERE id = $1",
      [requestId]
    );

    if (requestCheck.rows.length === 0) {
      return res.status(404).json({ message: "Request not found" });
    }

    const requestRow = requestCheck.rows[0];
    if (req.user.role !== "support" && Number(req.user.storeId) !== Number(requestRow.store_id)) {
      return res.status(403).json({ message: "Access denied" });
    }

    const resolvedAuthorType = req.user.role === "support" ? "support" : "store";

    const result = await pool.query(
      `INSERT INTO comments (request_id, author_type, text)
       VALUES ($1, $2, $3)
       RETURNING id, request_id, author_type, text, created_at`,
      [requestId, resolvedAuthorType, text.trim()]
    );

    if (resolvedAuthorType === "support") {
      try {
        const meta = await pool.query(
          `SELECT r.title, s.id AS store_pk, s.contact_email
           FROM requests r
           JOIN stores s ON s.id = r.store_id
           WHERE r.id = $1`,
          [requestId]
        );
        const row = meta.rows[0];
        if (row) {
          const threadTitle =
            String(row.title || "").replace(/\r?\n/g, " ").trim() || "Обращение";
          await pool.query(
            `INSERT INTO store_notifications (store_id, request_id, title, body)
             VALUES ($1, $2, $3, $4)`,
            [
              row.store_pk,
              requestId,
              `Ответ по заявке «${threadTitle}»`,
              text.trim().slice(0, 2000),
            ]
          );

          const snippet = text.trim().slice(0, 400);
          sendMail({
            to: row.contact_email,
            subject: `Ответ службы поддержки — «${threadTitle}»`,
            text:
              `Здравствуйте.\n\n` +
              `По вашей заявке «${threadTitle}» получен ответ поддержки.\n\n` +
              `---\n${snippet}\n---\n\n` +
              `Откройте личный кабинет на портале для полного текста и вложений.`,
          }).catch((e) => console.error("[mail]", e.message));
        }
      } catch (e) {
        console.error(
          "[notifications] Ответ сохранён, но уведомление/почта не отработали:",
          e.message
        );
      }
    } else {
      try {
        const meta = await pool.query(
          `SELECT r.title FROM requests r WHERE r.id = $1`,
          [requestId]
        );
        const row = meta.rows[0];
        if (row) {
          const threadTitle =
            String(row.title || "").replace(/\r?\n/g, " ").trim() || "Обращение";
          await insertSupportNotification(
            requestId,
            `Сообщение магазина по «${threadTitle}»`,
            text.trim().slice(0, 2000)
          );
        }
      } catch (e) {
        console.error(
          "[support_notifications] Комментарий сохранён, уведомление не создано:",
          e.message
        );
      }
    }

    return res.status(201).json(result.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.patch("/requests/:id/feedback", requireAuth, async (req, res) => {
  try {
    if (req.user.role !== "store") {
      return res.status(403).json({ message: "Only store can send feedback" });
    }

    const requestId = Number(req.params.id);
    const { helped } = req.body;

    if (typeof helped !== "boolean") {
      return res.status(400).json({ message: "helped (boolean) is required" });
    }

    const requestCheck = await pool.query(
      "SELECT id, store_id, status FROM requests WHERE id = $1",
      [requestId]
    );

    if (requestCheck.rows.length === 0) {
      return res.status(404).json({ message: "Request not found" });
    }

    const requestRow = requestCheck.rows[0];
    if (Number(req.user.storeId) !== Number(requestRow.store_id)) {
      return res.status(403).json({ message: "Access denied" });
    }

    const nextStatus = helped ? "resolved" : "in_progress";
    const feedbackText = helped
      ? "Магазин подтвердил эффективность предоставленного решения."
      : "Магазин сообщил, что требуется дополнительная проверка и доработка решения.";

    const updateResult = await pool.query(
      `UPDATE requests
       SET status = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, store_id, title, category, priority, status, created_at, updated_at`,
      [nextStatus, requestId]
    );

    if (requestRow.status !== nextStatus) {
      await pool.query(
        `INSERT INTO status_history (request_id, old_status, new_status, changed_by)
         VALUES ($1, $2, $3, $4)`,
        [requestId, requestRow.status, nextStatus, "store"]
      );
    }

    await pool.query(
      `INSERT INTO comments (request_id, author_type, text)
       VALUES ($1, $2, $3)`,
      [requestId, "store", feedbackText]
    );

    const threadTitle =
      String(requestRow.title || "").replace(/\r?\n/g, " ").trim() || "Обращение";
    await insertSupportNotification(
      requestId,
      `Оценка магазина по «${threadTitle}»`,
      feedbackText
    );

    return res.json(updateResult.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.patch("/requests/:id/close", requireAuth, async (req, res) => {
  try {
    if (req.user.role !== "store") {
      return res.status(403).json({ message: "Only store can close request" });
    }

    const requestId = Number(req.params.id);
    const requestCheck = await pool.query(
      "SELECT id, store_id, status FROM requests WHERE id = $1",
      [requestId]
    );

    if (requestCheck.rows.length === 0) {
      return res.status(404).json({ message: "Request not found" });
    }

    const requestRow = requestCheck.rows[0];
    if (Number(req.user.storeId) !== Number(requestRow.store_id)) {
      return res.status(403).json({ message: "Access denied" });
    }

    if (requestRow.status === "closed") {
      return res.json({ message: "Request already closed" });
    }

    const updateResult = await pool.query(
      `UPDATE requests
       SET status = 'closed', updated_at = NOW()
       WHERE id = $1
       RETURNING id, store_id, title, category, priority, status, created_at, updated_at`,
      [requestId]
    );

    await pool.query(
      `INSERT INTO status_history (request_id, old_status, new_status, changed_by)
       VALUES ($1, $2, $3, $4)`,
      [requestId, requestRow.status, "closed", "store"]
    );

    await pool.query(
      `INSERT INTO comments (request_id, author_type, text)
       VALUES ($1, $2, $3)`,
      [requestId, "store", "Магазин подтвердил выполнение работ и закрыл заявку."]
    );

    const threadTitle =
      String(requestRow.title || "").replace(/\r?\n/g, " ").trim() || "Обращение";
    await insertSupportNotification(
      requestId,
      `Магазин закрыл заявку «${threadTitle}»`,
      "Магазин подтвердил выполнение работ и закрыл заявку."
    );

    return res.json(updateResult.rows[0]);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.post(
  "/requests/:id/attachments",
  requireAuth,
  (req, res, next) => {
    uploadFiles.array("files", 5)(req, res, (err) => {
      if (err) {
        return res.status(400).json({ message: err.message || "Ошибка загрузки файлов" });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const requestId = Number(req.params.id);
      const reqRow = await pool.query("SELECT id, store_id FROM requests WHERE id = $1", [requestId]);
      if (reqRow.rows.length === 0) {
        return res.status(404).json({ message: "Request not found" });
      }
      const row = reqRow.rows[0];
      if (req.user.role !== "support" && Number(req.user.storeId) !== Number(row.store_id)) {
        return res.status(403).json({ message: "Access denied" });
      }
      const files = req.files || [];
      if (!files.length) {
        return res.status(400).json({ message: "Выберите хотя бы один файл" });
      }
      const inserted = [];
      for (const f of files) {
        const ins = await pool.query(
          `INSERT INTO request_attachments (request_id, stored_filename, original_filename, mime_type, byte_size)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, original_filename, mime_type, byte_size, created_at`,
          [requestId, f.filename, f.originalname, f.mimetype || null, f.size || null]
        );
        inserted.push(ins.rows[0]);
      }
      await pool.query("UPDATE requests SET updated_at = NOW() WHERE id = $1", [requestId]);

      if (req.user.role !== "support") {
        const tr = await pool.query("SELECT title FROM requests WHERE id = $1", [requestId]);
        const trow = tr.rows[0];
        const threadTitle =
          String(trow?.title || "").replace(/\r?\n/g, " ").trim() || "Обращение";
        const names = files.map((f) => f.originalname).filter(Boolean).join(", ");
        await insertSupportNotification(
          requestId,
          `Новые вложения к «${threadTitle}»`,
          names || `${files.length} файл(ов)`
        );
      }

      return res.status(201).json({ attachments: inserted });
    } catch (error) {
      return res.status(500).json({ message: error.message });
    }
  }
);

app.get("/requests/:rid/attachments/:aid", async (req, res) => {
  try {
    const payload = authPayloadFromQueryOrHeader(req);
    if (!payload) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    const requestId = Number(req.params.rid);
    const attachmentId = Number(req.params.aid);

    const att = await pool.query(
      `SELECT a.*, r.store_id
       FROM request_attachments a
       JOIN requests r ON r.id = a.request_id
       WHERE a.id = $1 AND a.request_id = $2`,
      [attachmentId, requestId]
    );
    if (att.rows.length === 0) {
      return res.status(404).json({ message: "Attachment not found" });
    }
    const a = att.rows[0];
    if (payload.role !== "support" && Number(payload.storeId) !== Number(a.store_id)) {
      return res.status(403).json({ message: "Access denied" });
    }
    const filePath = path.join(uploadsRoot, a.stored_filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: "File missing" });
    }
    res.setHeader("Content-Type", a.mime_type || "application/octet-stream");
    const safeName = encodeURIComponent(a.original_filename || "file");
    res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${safeName}`);
    return res.sendFile(path.resolve(filePath));
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.get("/notifications", requireAuth, async (req, res) => {
  try {
    if (req.user.role === "support") {
      const result = await pool.query(
        `SELECT n.id, n.request_id, n.title, n.body, n.is_read, n.created_at, r.title AS request_title
         FROM support_notifications n
         JOIN requests r ON r.id = n.request_id
         ORDER BY n.id DESC
         LIMIT 100`
      );
      return res.json(result.rows);
    }
    if (req.user.role !== "store") {
      return res.json([]);
    }
    const result = await pool.query(
      `SELECT n.id, n.request_id, n.title, n.body, n.is_read, n.created_at, r.title AS request_title
       FROM store_notifications n
       JOIN requests r ON r.id = n.request_id
       WHERE n.store_id = $1
       ORDER BY n.id DESC
       LIMIT 100`,
      [req.user.storeId]
    );
    return res.json(result.rows);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.patch("/notifications/read-all", requireAuth, async (req, res) => {
  try {
    if (req.user.role === "support") {
      await pool.query(
        "UPDATE support_notifications SET is_read = TRUE WHERE is_read = FALSE"
      );
      return res.json({ ok: true });
    }
    if (req.user.role !== "store") {
      return res.status(403).json({ message: "Forbidden" });
    }
    await pool.query(
      "UPDATE store_notifications SET is_read = TRUE WHERE store_id = $1 AND is_read = FALSE",
      [req.user.storeId]
    );
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.patch("/notifications/for-request/:requestId/read", requireAuth, async (req, res) => {
  try {
    const requestId = Number(req.params.requestId);
    if (req.user.role === "support") {
      await pool.query(
        "UPDATE support_notifications SET is_read = TRUE WHERE request_id = $1 AND is_read = FALSE",
        [requestId]
      );
      return res.json({ ok: true });
    }
    if (req.user.role !== "store") {
      return res.status(403).json({ message: "Forbidden" });
    }
    await pool.query(
      "UPDATE store_notifications SET is_read = TRUE WHERE store_id = $1 AND request_id = $2",
      [req.user.storeId, requestId]
    );
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.patch("/notifications/:nid/read", requireAuth, async (req, res) => {
  try {
    const nid = Number(req.params.nid);
    if (req.user.role === "support") {
      const upd = await pool.query(
        "UPDATE support_notifications SET is_read = TRUE WHERE id = $1 RETURNING id",
        [nid]
      );
      if (upd.rows.length === 0) {
        return res.status(404).json({ message: "Not found" });
      }
      return res.json({ ok: true });
    }
    if (req.user.role !== "store") {
      return res.status(403).json({ message: "Forbidden" });
    }
    const upd = await pool.query(
      "UPDATE store_notifications SET is_read = TRUE WHERE id = $1 AND store_id = $2 RETURNING id",
      [nid, req.user.storeId]
    );
    if (upd.rows.length === 0) {
      return res.status(404).json({ message: "Not found" });
    }
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

app.get("/stores", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, name FROM stores WHERE is_active = TRUE ORDER BY name ASC"
    );
    return res.json(result.rows);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
});

ensureStoreNotificationsSchema().then(() => {
  app.listen(PORT, () => {
    console.log(`Server started on http://localhost:${PORT}`);
  });
});