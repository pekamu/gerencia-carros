var { MongoClient, ObjectId } = require('mongodb')

var url = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017'
var cliente = new MongoClient(url, { serverSelectionTimeoutMS: 5000 })
var db = cliente.db('gerencia_carros')
var usuarios = db.collection('usuarios')
var carros = db.collection('carros')

function porId(id) {
  return { _id: ObjectId.isValid(id) ? new ObjectId(id) : null }
}

async function conectar() {
  await cliente.connect()
  const existentes = await db.listCollections().toArray()
  const nomes = existentes.map(colecao => colecao.name)
  for (const nome of ['usuarios', 'carros']) {
    if (!nomes.includes(nome)) await db.createCollection(nome)
  }
  await usuarios.createIndex({ login: 1 }, { unique: true })
}

function criarUsuario(usuario) {
  return usuarios.insertOne(usuario)
}

function buscarUsuario(login) {
  return usuarios.findOne({ login })
}

function criarCarro(carro) {
  return carros.insertOne(carro)
}

function listarCarros() {
  return carros.find().sort({ marca: 1, modelo: 1 }).toArray()
}

function buscarCarro(id) {
  return carros.findOne(porId(id))
}

function atualizarCarro(id, dados) {
  return carros.updateOne(porId(id), { $set: dados })
}

async function venderCarro(id) {
  const resultado = await carros.updateOne(
    { ...porId(id), qtde_disponivel: { $gt: 0 } },
    { $inc: { qtde_disponivel: -1 } }
  )
  return resultado.modifiedCount === 1
}

function removerCarro(id) {
  return carros.deleteOne(porId(id))
}

module.exports = {
  conectar,
  criarUsuario,
  buscarUsuario,
  criarCarro,
  listarCarros,
  buscarCarro,
  atualizarCarro,
  venderCarro,
  removerCarro
}
