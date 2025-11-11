import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import sqlite3 from "sqlite3";
import bcrypt from "bcrypt";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const db = new sqlite3.Database(path.join(__dirname, "backend","data","db.sqlite"), (err) => {
  if(err) console.log("DB ERROR:", err);
});

const run = (q,p=[])=>new Promise((res,rej)=>db.run(q,p,function(e){e?rej(e):res(this);}));
const get = (q,p=[])=>new Promise((res,rej)=>db.get(q,p,(e,r)=>e?rej(e):res(r)));
const all = (q,p=[])=>new Promise((res,rej)=>db.all(q,p,(e,r)=>e?rej(e):res(r)));

// LOGIN
app.post("/api/login", async (req,res)=>{
  try{
    const {email,password}=req.body;
    const u = await get(`SELECT * FROM Usuarios WHERE email=?`,[email]);
    if(!u) return res.status(400).json({error:"Usuario no encontrado"});
    const ok = await bcrypt.compare(password,u.password);
    if(!ok) return res.status(400).json({error:"Contraseña incorrecta"});
    res.json({ok:true,user:{id:u.Id,name:u.name,role:u.rol,email:u.email}});
  }catch(e){res.status(500).json({error:e.message});}
});

// REGISTER
app.post("/api/register", async (req,res)=>{
  try{
    const {name,email,password,role}=req.body;
    if(!name||!email||!password) return res.status(400).json({error:"Faltan datos"});
    const ex=await get(`SELECT Id FROM Usuarios WHERE email=?`,[email]);
    if(ex) return res.status(409).json({error:"El correo ya está registrado"});
    const h = await bcrypt.hash(password,10);
    await run(`INSERT INTO Usuarios (name,email,password,rol) VALUES (?,?,?,?)`,[name,email,h,role||"Instructor"]);
    res.json({ok:true});
  }catch(e){res.status(500).json({error:e.message});}
});

// AULAS
app.get("/api/aulas", async (req,res)=>{
  res.json(await all(`SELECT * FROM Aulas`));
});

// RECURSOS
app.get("/api/aulas/:id/recursos", async (req,res)=>{
  res.json(await all(`SELECT * FROM Recursos WHERE Aula_id=?`,[req.params.id]));
});

// DAÑOS
app.post("/api/danios", async (req,res)=>{
  try{
    const {recurso_id,descripcion}=req.body;
    await run(`INSERT INTO Danios (Recurso_id,Descripcion) VALUES (?,?)`,[recurso_id,descripcion||""]);
    await run(`UPDATE Recursos SET estado='dañado' WHERE Id=?`,[recurso_id]);
    res.json({ok:true});
  }catch(e){res.status(500).json({error:e.message});}
});

// RESERVAS
app.post("/api/reservas", async (req,res)=>{
  try{
    const {Aula_id,Usuario_id,Fecha_inicio,Fecha_fin}=req.body;
    const conflict=await get(`SELECT Id FROM Reservas WHERE Aula_id=? AND Fecha_fin>? AND Fecha_inicio<? AND estado='Reservado'`,[Aula_id,Fecha_inicio,Fecha_fin]);
    if(conflict) return res.status(409).json({error:"El aula ya está reservada"});
    await run(`INSERT INTO Reservas (Aula_id,Usuario_id,Fecha_inicio,Fecha_fin,estado) VALUES (?,?,?,?,?)`,[Aula_id,Usuario_id,Fecha_inicio,Fecha_fin,'Reservado']);
    res.json({ok:true});
  }catch(e){res.status(500).json({error:e.message});}
});

// AULA ACTIVA
app.get("/api/aulas/:id/reserva_activa", async (req,res)=>{
  const now=new Date().toISOString();
  const r=await get(`SELECT r.*,u.name as usuario FROM Reservas r JOIN Usuarios u ON u.Id=r.Usuario_id WHERE r.Aula_id=? AND r.Fecha_fin>? AND r.estado='Reservado' ORDER BY r.Fecha_inicio DESC LIMIT 1`,[req.params.id,now]);
  res.json(r||{});
});

// DASHBOARD
app.get("/api/aulas/resumen", async (req,res)=>{
  const aulas=await all(`SELECT * FROM Aulas`);
  const now=new Date().toISOString();
  const rs=await all(`SELECT r.Aula_id,u.name as usuario,r.Fecha_fin FROM Reservas r JOIN Usuarios u ON u.Id=r.Usuario_id WHERE r.Fecha_fin>? AND r.estado='Reservado'`,[now]);
  const map={}; rs.forEach(r=>map[r.Aula_id]=r);
  res.json(aulas.map(a=>({...a,ocupado:!!map[a.Id],reservado_por:map[a.Id]?.usuario||null,hasta:map[a.Id]?.Fecha_fin||null})));
});

// fallback
app.get("*",(req,res)=>{
  res.sendFile(path.join(__dirname,"index.html"));
});

const PORT=process.env.PORT||3000;
app.listen(PORT,()=>console.log("SERVER ON",PORT));
