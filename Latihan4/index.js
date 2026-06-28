const express = require("express");
const mysql2 = require("mysql2");
const session = require("express-session");
const path = require("path");

const app = express();
const port = 3000;

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use("/plugins", express.static(path.join(__dirname, "public", "plugins")));
app.use("/dist", express.static(path.join(__dirname, "public", "dist")));

app.use(
  session({
    secret: "rahasia_sesi",
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 60 * 60 * 1000 },
  }),
);

const dbcon = mysql2.createConnection({
  host: "localhost",
  user: "root",
  password: "",
  database: "dbkampus",
});

dbcon.connect((err) => {
  if (err) {
    console.error("Error connecting to database:", err);
    return;
  }
});

function cekRole(roleYangDiperbolehkan) {
  return function (req, res, next) {
    const isApi = req.path.startsWith("/api/") || req.path.startsWith("/data/") || req.headers.accept?.includes("application/json");
    if (!req.session || !req.session.user) {
      if (isApi) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized: User not logged in",
        });
      }
      return res.redirect("/login.html");
    }
    const typeUser = req.session.user.type_user;
    if (!roleYangDiperbolehkan.includes(typeUser)) {
      if (isApi) {
        return res.status(403).json({
          success: false,
          message: "Akses ditolak, Anda tidak memilik hak Akses",
        });
      }
      return res.status(403).send("Akses ditolak, Anda tidak memilik hak Akses");
    }
    next();
  };
}
app.get("/", (req, res) => {
  if (!req.session || !req.session.user) {
    return res.redirect("/login.html");
  }
  if (req.session.user.type_user === "admin") {
    return res.redirect("/admin/");
  }
  if (req.session.user.type_user === "mahasiswa") {
    return res.redirect("/mahasiswa/");
  }
  return res.redirect("/login.html");
});

app.get("/data/mahasiswa", (req, res) => {
  let sql = "SELECT * FROM mahasiswa";
  dbcon.query(sql, (err, results) => {
    if (err) {
      console.error("Error fetching data:", err);
      res.status(500).json({ error: "Database query error" });
      throw err;
    }
    res.json(results);
  });
});

app.get("/login.html", (req, res) => {
  if (req.session && req.session.user) {
    return res.redirect("/");
  }
  res.sendFile(path.join(__dirname, "public", "login.html"));
});

app.post("/login", (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({
      success: false,
      message: "Username dan password harus diisi!!",
    });
  }

  const sql = "SELECT id_user, username, password, type_user FROM user WHERE username = ? AND password = ? LIMIT 1";

  dbcon.query(sql, [username, password], (err, results) => {
    if (err) {
      console.error("Error during login:", err);

      return res.status(500).json({
        success: false,
        message: "Database query error",
      });
    }

    if (results.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Username atau password salah",
      });
    }

    const user = results[0];

    req.session.user = {
      id_user: user.id_user,
      username: user.username,
      type_user: user.type_user,
    };

    let redirectUrl = "/login.html";

    if (user.type_user == "admin") {
      redirectUrl = "/admin/";
    } else if (user.type_user == "mahasiswa") {
      redirectUrl = "/mahasiswa/";
    } else {
      return res.status(403).json({
        success: false,
        message: "Tipe user tidak valid",
      });
    }

    return res.json({
      success: true,
      message: "Login berhasil",
      redirectUrl: redirectUrl,
      user: {
        id_user: user.id_user,
        username: user.username,
        type_user: user.type_user,
      },
    });
  });
});

app.post("/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({
        success: false,
        message: "Gagal logout",
      });
    }

    res.clearCookie("connect.sid");

    return res.json({
      success: true,
      message: "Logout berhasil",
    });
  });
});

app.post("/data/mahasiswa", cekRole(["admin"]), (req, res) => {
  const { nim, nama, angkatan, jurusan, jk } = req.body;
  console.log(req.body);
  if (!nim || !nama || !angkatan || !jurusan || !jk) {
    return res.status(400).json({
      status: false,
      message: "Semua field wajib diisi",
    });
  }

  const sql = `
    INSERT INTO mahasiswa 
    (nim, nama, angkatan, jurusan, jk)
    VALUES (?, ?, ?, ?, ?)
  `;

  dbcon.query(sql, [nim, nama, angkatan, jurusan, jk], (err, result) => {
    if (err) {
      console.error(err);

      return res.status(500).json({
        status: false,
        message: "Gagal menambahkan data mahasiswa",
      });
    }

    res.json({
      status: true,
      message: "Data mahasiswa berhasil ditambahkan",
    });
  });
});

app.get("/data/mahasiswa/:nim", cekRole(["admin"]), (req, res) => {
  const nim = req.params.nim;

  const sql = "SELECT * FROM mahasiswa WHERE nim = ? LIMIT 1";

  dbcon.query(sql, [nim], (err, results) => {
    if (err) {
      console.error("Error MySQL:", err);

      return res.status(500).json({
        status: false,
        message: "Gagal mengambil data mahasiswa",
      });
    }

    if (results.length === 0) {
      return res.status(404).json({
        status: false,
        message: "Data mahasiswa tidak ditemukan",
      });
    }

    res.json({
      status: true,
      data: results[0],
    });
  });
});

app.put("/data/mahasiswa/:nim", cekRole(["admin"]), (req, res) => {
  const nimLama = req.params.nim;
  const { nama, angkatan, jurusan, jk } = req.body;

  if (!nama || !angkatan || !jurusan || !jk) {
    return res.status(400).json({
      status: false,
      message: "Semua field wajib diisi",
    });
  }

  const sql = `
    UPDATE mahasiswa
    SET nama = ?, angkatan = ?, jurusan = ?, jk = ?
    WHERE nim = ?
  `;

  dbcon.query(sql, [nama, angkatan, jurusan, jk, nimLama], (err, result) => {
    if (err) {
      console.error("Error MySQL:", err);

      return res.status(500).json({
        status: false,
        message: "Gagal mengubah data mahasiswa",
      });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({
        status: false,
        message: "Data mahasiswa tidak ditemukan",
      });
    }

    res.json({
      status: true,
      message: "Data mahasiswa berhasil diubah",
    });
  });
});

app.delete("/data/mahasiswa/:nim", cekRole(["admin"]), (req, res) => {
  const nim = req.params.nim;

  const sql = "DELETE FROM mahasiswa WHERE nim = ?";

  dbcon.query(sql, [nim], (err, result) => {
    if (err) {
      console.error("Error delete mahasiswa:", err);

      return res.status(500).json({
        status: false,
        message: "Gagal menghapus data mahasiswa",
      });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({
        status: false,
        message: "Data mahasiswa tidak ditemukan",
      });
    }

    res.json({
      status: true,
      message: "Data mahasiswa berhasil dihapus",
    });
  });
});

app.use("/admin", cekRole(["admin"]), express.static(path.join(__dirname, "public", "admin")));
app.use("/mahasiswa", cekRole(["mahasiswa"]), express.static(path.join(__dirname, "public", "mahasiswa")));

app.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});
