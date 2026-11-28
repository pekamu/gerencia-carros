const express = require('express')
const session = require('express-session')
const crypto = require('crypto')
const path = require('path')
const banco = require('./banco')

const app = express()
const porta = 80

app.set('view engine', 'ejs')
app.set('views', path.join(__dirname, 'views'))
app.use(express.static(path.join(__dirname, 'public')))
app.use(express.urlencoded({ extended: false }))
app.use(session({
  secret: 'chave-secreta-da-garagem',
  resave: false,
  saveUninitialized: false
}))

app.use((req, res, next) => {
  res.locals.usuario = req.session.usuario || null
  res.locals.aviso = req.session.aviso || null
  delete req.session.aviso
  next()
})

function avisar(req, tipo, texto) {
  req.session.aviso = { tipo, texto }
}

function exigirLogin(req, res, next) {
  if (req.session.usuario) return next()
  avisar(req, 'erro', 'Entre na sua conta para gerenciar os carros.')
  res.redirect('/login')
}

function protegerSenha(senha, sal = crypto.randomBytes(16).toString('hex')) {
  return sal + ':' + crypto.scryptSync(senha, sal, 64).toString('hex')
}

function senhaConfere(senha, senhaGuardada) {
  const [sal] = senhaGuardada.split(':')
  return protegerSenha(senha, sal) === senhaGuardada
}

function texto(valor) {
  return String(valor || '').trim()
}

function lerCarro(dados) {
  return {
    marca: texto(dados.marca),
    modelo: texto(dados.modelo),
    ano: Number(dados.ano),
    qtde_disponivel: Number(dados.qtde_disponivel)
  }
}

function carroValido(carro) {
  return Boolean(carro.marca && carro.modelo) &&
    Number.isInteger(carro.ano) && carro.ano >= 1900 && carro.ano <= 2100 &&
    Number.isInteger(carro.qtde_disponivel) && carro.qtde_disponivel >= 0
}

app.get('/', (req, res) => {
  res.redirect('/projetos')
})

app.get('/projetos', (req, res) => {
  res.render('projetos', { titulo: 'Projetos' })
})

app.get('/cadastro', (req, res) => {
  res.render('cadastro', { titulo: 'Criar conta' })
})

app.post('/cadastro', async (req, res) => {
  const nome = texto(req.body.nome)
  const login = texto(req.body.login)
  const senha = String(req.body.senha || '')

  if (!nome || !login || !senha) {
    avisar(req, 'erro', 'Preencha todos os campos, por favor.')
    return res.redirect('/cadastro')
  }

  if (await banco.buscarUsuario(login)) {
    avisar(req, 'erro', 'Esse login já está em uso. Que tal tentar outro?')
    return res.redirect('/cadastro')
  }

  await banco.criarUsuario({ nome, login, senha: protegerSenha(senha) })
  avisar(req, 'sucesso', 'Conta criada! Agora é só entrar.')
  res.redirect('/login')
})

app.get('/login', (req, res) => {
  res.render('login', { titulo: 'Entrar' })
})

app.post('/login', async (req, res) => {
  const login = texto(req.body.login)
  const senha = String(req.body.senha || '')
  const usuario = await banco.buscarUsuario(login)

  if (!usuario || !senhaConfere(senha, usuario.senha)) {
    avisar(req, 'erro', 'Login ou senha incorretos. Tente novamente.')
    return res.redirect('/login')
  }

  req.session.usuario = { nome: usuario.nome, login: usuario.login }
  avisar(req, 'sucesso', `Que bom ter você aqui, ${usuario.nome}!`)
  res.redirect('/gerencia')
})

app.post('/sair', (req, res) => {
  req.session.destroy(() => res.redirect('/login'))
})

app.get('/carros', async (req, res) => {
  const carros = await banco.listarCarros()
  res.render('carros', { titulo: 'Carros disponíveis', carros })
})

app.get('/gerencia', exigirLogin, async (req, res) => {
  const carros = await banco.listarCarros()
  res.render('gerencia', { titulo: 'Gerência', carros })
})

app.post('/gerencia/novo', exigirLogin, async (req, res) => {
  const carro = lerCarro(req.body)

  if (!carroValido(carro)) {
    avisar(req, 'erro', 'Confira os dados do carro e tente de novo.')
    return res.redirect('/gerencia')
  }

  await banco.criarCarro(carro)
  avisar(req, 'sucesso', `${carro.marca} ${carro.modelo} cadastrado com sucesso!`)
  res.redirect('/gerencia')
})

app.get('/gerencia/editar/:id', exigirLogin, async (req, res) => {
  const carro = await banco.buscarCarro(req.params.id)

  if (!carro) {
    avisar(req, 'erro', 'Não encontramos esse carro.')
    return res.redirect('/gerencia')
  }

  res.render('editar', { titulo: 'Atualizar carro', carro })
})

app.post('/gerencia/editar/:id', exigirLogin, async (req, res) => {
  const carro = lerCarro(req.body)

  if (!carroValido(carro)) {
    avisar(req, 'erro', 'Confira os dados do carro e tente de novo.')
    return res.redirect(`/gerencia/editar/${req.params.id}`)
  }

  await banco.atualizarCarro(req.params.id, carro)
  avisar(req, 'sucesso', 'Carro atualizado!')
  res.redirect('/gerencia')
})

app.post('/gerencia/vender/:id', exigirLogin, async (req, res) => {
  const vendido = await banco.venderCarro(req.params.id)

  if (vendido) {
    avisar(req, 'sucesso', 'Venda registrada. Parabéns!')
  } else {
    avisar(req, 'erro', 'Esgotado! Não há unidades desse carro para vender.')
  }

  res.redirect('/gerencia')
})

app.post('/gerencia/remover/:id', exigirLogin, async (req, res) => {
  await banco.removerCarro(req.params.id)
  avisar(req, 'sucesso', 'Carro removido.')
  res.redirect('/gerencia')
})

app.use((req, res) => {
  res.status(404).render('erro', {
    titulo: 'Página não encontrada',
    mensagem: 'Parece que você pegou um caminho errado.'
  })
})

app.use((erro, req, res, next) => {
  console.error(erro)
  res.status(500).render('erro', {
    titulo: 'Algo deu errado',
    mensagem: 'Tivemos um problema por aqui. Tente novamente em instantes.'
  })
})

banco.conectar()
  .then(() => {
    app.listen(porta, erro => {
      if (erro) throw erro
      console.log('Servidor rodando em http://localhost')
    })
  })
  .catch(erro => {
    console.error('Não foi possível iniciar o site:', erro.message)
    process.exit(1)
  })
