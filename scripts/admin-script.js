'use strict';

/* =========================================================================
   ARCA DE NOÉ — painel administrativo
   ========================================================================= */

const API_URL = 'https://arca-de-noe.rga.tec.br';
const PLACEHOLDER = 'assets/imgs/placeholder.svg';
const CHAVES_SESSAO = ['jwt_token', 'nome', 'cargo', 'usuario.id'];

const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
const $$ = (seletor, raiz = document) => Array.from(raiz.querySelectorAll(seletor));

const estado = {
    animais: [], solicitacoes: [], diario: [], lancamentos: [], estrelas: [], documentos: [], parceiros: [],
    filtroSolicitacoes: 'todas'
};

/* ------------------------------------------------------------------ utilidades */
function esc(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Só aceita imagem em data URL, https ou arquivo do próprio site. "null", vazio e o antigo
// "default-placeholder.jpeg" (arquivo que não existe) viram o placeholder, em vez de imagem quebrada.
function imgSegura(src) {
    if (typeof src !== 'string') return PLACEHOLDER;
    const s = src.trim();
    if (!s || /^(null|undefined)$/i.test(s) || s.includes('default-placeholder')) return PLACEHOLDER;
    return /^(data:image\/(png|jpe?g|webp|gif);base64,|https:\/\/|\/?assets\/)/i.test(s) ? s : PLACEHOLDER;
}

const moeda = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const soDigitos = (t) => String(t ?? '').replace(/\D/g, '');
const hojeISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const mesAtualISO = () => hojeISO().slice(0, 7);

function dataBR(texto) {
    const m = String(texto ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(texto ?? '');
}

function icones() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
}

function lerArquivo(arquivo) {
    return new Promise((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onload = () => resolve(leitor.result);
        leitor.onerror = () => reject(leitor.error);
        leitor.readAsDataURL(arquivo);
    });
}

// Reduz a imagem antes de enviar (base64 gigante deixa o site e o banco lentos)
function comprimirImagem(arquivo, maxLado = 1200, qualidade = 0.8) {
    return new Promise((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onerror = () => reject(leitor.error);
        leitor.onload = (ev) => {
            const img = new Image();
            img.onerror = () => reject(new Error('Imagem inválida'));
            img.onload = () => {
                let { width, height } = img;
                const escala = Math.min(1, maxLado / Math.max(width, height));
                width = Math.round(width * escala);
                height = Math.round(height * escala);
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#fff'; // PNG com transparência vira JPEG sem fundo preto
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', qualidade));
            };
            img.src = ev.target.result;
        };
        leitor.readAsDataURL(arquivo);
    });
}

function extensaoDe(dataUrl) {
    const m = String(dataUrl).match(/^data:([^;,]+)/);
    const mime = m ? m[1] : '';
    return ({ 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' })[mime] || 'bin';
}
const ehPdf = (dataUrl) => /^data:application\/pdf/i.test(String(dataUrl));
const ehDataUrl = (v) => typeof v === 'string' && /^data:[^;,]+[;,]/.test(v);

/* ------------------------------------------------------------------ avisos e confirmação */
function toast(mensagem, tipo = 'ok') {
    const caixa = $('#toasts');
    const icone = tipo === 'ok' ? 'circle-check' : tipo === 'erro' ? 'circle-alert' : 'info';
    const el = document.createElement('div');
    el.className = `toast toast--${tipo}`;
    el.innerHTML = `<i data-lucide="${icone}"></i><span>${esc(mensagem)}</span>`;
    caixa.appendChild(el);
    icones();
    setTimeout(() => el.remove(), tipo === 'erro' ? 6500 : 3800);
}

function confirmar({ titulo = 'Confirmar', texto = '', rotulo = 'Sim, apagar', perigo = true } = {}) {
    return new Promise((resolve) => {
        const dlg = $('#dlg-confirmar');
        $('#confirmar-titulo').textContent = titulo;
        $('#confirmar-texto').textContent = texto;
        const ok = $('#confirmar-ok');
        ok.textContent = rotulo;
        ok.className = `btn ${perigo ? 'btn-danger' : 'btn-primary'}`;
        const cancelar = $('#confirmar-cancelar');
        const limpar = (resposta) => {
            ok.onclick = cancelar.onclick = null;
            dlg.onclose = null;
            if (dlg.open) dlg.close();
            resolve(resposta);
        };
        ok.onclick = () => limpar(true);
        cancelar.onclick = () => limpar(false);
        dlg.onclose = () => limpar(false); // Esc ou clique fora
        abrirDialogo(dlg);
    });
}

/* ------------------------------------------------------------------ diálogos */
function abrirDialogo(dlg) {
    if (!dlg.open) dlg.showModal();
    document.body.classList.add('no-scroll');
}

function iniciarDialogos() {
    $$('dialog.dlg').forEach((dlg) => {
        dlg.addEventListener('close', () => {
            if (!$$('dialog.dlg[open]').length) document.body.classList.remove('no-scroll');
        });
        // data-fixo: não fecha por Esc nem clique fora (ex.: envio em andamento)
        if (dlg.hasAttribute('data-fixo')) dlg.addEventListener('cancel', (e) => e.preventDefault());
        else dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
        $$('[data-close]', dlg).forEach((b) => b.addEventListener('click', () => dlg.close()));
    });
}

/* ------------------------------------------------------------------ visualizador de fotos */
const lightbox = { itens: [], indice: 0, titulo: '' };

function abrirLightbox(itens, indice = 0, titulo = '') {
    const validos = itens.filter((i) => i && i.src);
    if (!validos.length) return;
    Object.assign(lightbox, { itens: validos, indice, titulo });
    mostrarFotoLightbox();
    abrirDialogo($('#dlg-lightbox'));
}

function mostrarFotoLightbox() {
    const { itens, indice, titulo } = lightbox;
    const item = itens[indice];
    $('#lb-img').src = item.src;
    $('#lb-img').alt = item.alt || titulo || 'Foto';
    $('#lb-titulo').textContent = titulo || '';
    $('#lb-legenda').textContent = item.legenda || '';
    $('#lb-contador').textContent = itens.length > 1 ? `${indice + 1} / ${itens.length}` : '';
    $('#lb-prev').hidden = $('#lb-next').hidden = itens.length < 2;
}

function moverLightbox(passo) {
    const total = lightbox.itens.length;
    if (total < 2) return;
    lightbox.indice = (lightbox.indice + passo + total) % total;
    mostrarFotoLightbox();
}

function iniciarLightbox() {
    const dlg = $('#dlg-lightbox');
    $('#lb-fechar').addEventListener('click', () => dlg.close());
    $('#lb-prev').addEventListener('click', () => moverLightbox(-1));
    $('#lb-next').addEventListener('click', () => moverLightbox(1));
    dlg.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') moverLightbox(-1);
        if (e.key === 'ArrowRight') moverLightbox(1);
    });
    dlg.addEventListener('close', () => $('#lb-img').removeAttribute('src'));
}

/* ------------------------------------------------------------------ sessão e API */
function tokenExpirado(token) {
    try {
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        return payload.exp ? payload.exp * 1000 <= Date.now() : false;
    } catch (e) {
        return true;
    }
}

let sessaoEncerrando = false;
function encerrarSessao(aviso) {
    if (sessaoEncerrando) return;
    sessaoEncerrando = true;
    if (aviso) toast(aviso, 'erro');
    CHAVES_SESSAO.forEach((k) => localStorage.removeItem(k));
    setTimeout(() => window.location.replace('index.html'), aviso ? 1500 : 0);
}

function sairDoSistema() {
    encerrarSessao();
}

async function fetchAutenticado(endpoint, opcoes = {}) {
    const token = localStorage.getItem('jwt_token');
    const headers = Object.assign({}, opcoes.headers);
    if (token) headers.Authorization = `Bearer ${token}`;
    // Com FormData o navegador define o Content-Type (com o boundary) sozinho
    if (opcoes.body && !(opcoes.body instanceof FormData) && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    const resposta = await fetch(`${API_URL}${endpoint}`, Object.assign({}, opcoes, { headers }));
    // 401 = token vencido/inválido. (403 = logado sem permissão: NÃO desloga, só avisa.)
    if (resposta.status === 401) encerrarSessao('Sua sessão expirou. Entre novamente.');
    return resposta;
}

const enviarJson = (endpoint, metodo, corpo) =>
    fetchAutenticado(endpoint, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) });

async function falhou(resposta, padrao) {
    if (resposta.status === 401) return; // o aviso de sessão já foi mostrado
    let msg = padrao;
    if (resposta.status === 403) msg = 'Você não tem permissão para esta ação. (código 403)';
    else {
        try {
            const dados = await resposta.clone().json();
            if (dados && dados.erro) msg = dados.erro;
        } catch (e) { /* corpo sem JSON */ }
        if (msg === padrao) msg = `${padrao} (código ${resposta.status})`; // ajuda a achar a causa quando o servidor erra
    }
    toast(msg, 'erro');
}

function erroDeRede(erro) {
    console.error(erro);
    toast('Sem conexão com o servidor. Tente de novo.', 'erro');
}

// Executa uma ação com o botão travado ("Salvando...") e mostra falhas inesperadas
async function comBotao(botao, rotulo, acao) {
    if (!botao || botao.disabled) return;
    const original = botao.innerHTML;
    botao.disabled = true;
    botao.textContent = rotulo;
    try {
        await acao();
    } catch (erro) {
        erroDeRede(erro);
    } finally {
        botao.disabled = false;
        botao.innerHTML = original;
        icones();
    }
}

function esqueleto(container, qtd = 3) {
    container.innerHTML = Array.from({ length: qtd }, () => '<div class="skeleton"></div>').join('');
}

function vazio(titulo, texto) {
    return `<div class="empty"><strong>${esc(titulo)}</strong>${esc(texto)}</div>`;
}

/* ------------------------------------------------------------------ navegação */
const TITULOS = {
    dashboard: 'Início', solicitacoes: 'Solicitações', animais: 'Animais e prontuários', 'dia-a-dia': 'Dia-a-Dia',
    doacoes: 'Financeiro', estrelinhas: 'Estrelinhas', parceiros: 'Parceiros', documentos: 'Documentos'
};

const CARREGADORES = {
    dashboard: () => carregarResumo(),
    solicitacoes: () => carregarSolicitacoes(),
    animais: () => carregarAnimais(),
    'dia-a-dia': () => carregarDiarioAdmin(),
    doacoes: () => carregarFinanceiro(),
    estrelinhas: () => carregarEstrelinhas(),
    parceiros: () => carregarParceiros(),
    documentos: () => carregarDocumentosGerais()
};

function mostrarSecao(id, { carregar = true } = {}) {
    if (!TITULOS[id]) id = 'dashboard';
    $$('.admin-section').forEach((s) => { s.hidden = s.id !== id; s.classList.toggle('active', s.id === id); });
    $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.target === id));
    $('#titulo-secao').textContent = TITULOS[id];
    document.title = `${TITULOS[id]} | Painel Arca de Noé`;
    if (location.hash !== `#${id}`) history.replaceState(null, '', `#${id}`);
    fecharMenu();
    window.scrollTo({ top: 0 });
    if (carregar && CARREGADORES[id]) CARREGADORES[id]();
}

function abrirMenu() {
    $('#sidebar').classList.add('open');
    $('#sidebar-backdrop').classList.add('open');
    $('#btn-menu').setAttribute('aria-expanded', 'true');
}
function fecharMenu() {
    $('#sidebar').classList.remove('open');
    $('#sidebar-backdrop').classList.remove('open');
    $('#btn-menu').setAttribute('aria-expanded', 'false');
}

function iniciarNavegacao() {
    $$('.nav-btn').forEach((b) => b.addEventListener('click', () => mostrarSecao(b.dataset.target)));
    $$('[data-goto]').forEach((b) => b.addEventListener('click', () => mostrarSecao(b.dataset.goto)));
    $('#btn-menu').addEventListener('click', abrirMenu);
    $('#btn-fechar-menu').addEventListener('click', fecharMenu);
    $('#sidebar-backdrop').addEventListener('click', fecharMenu);
    $('#btn-sair').addEventListener('click', sairDoSistema);
    window.addEventListener('hashchange', () => mostrarSecao(location.hash.slice(1)));
}

/* ------------------------------------------------------------------ início (resumo) */
async function carregarResumo() {
    await Promise.allSettled([carregarSolicitacoes({ silencioso: true }), carregarAnimais({ silencioso: true }),
        carregarFinanceiro({ silencioso: true }), carregarDiarioAdmin({ silencioso: true })]);
    atualizarResumo();
}

function atualizarResumo() {
    const mes = mesAtualISO();
    const doMes = estado.lancamentos.filter((l) => String(l.data || '').startsWith(mes));
    const saldo = doMes.reduce((t, l) => t + (l.tipo === 'ENTRADA' ? 1 : -1) * (Number(l.valor) || 0), 0);
    $('#stat-solicitacoes').textContent = estado.solicitacoes.length;
    $('#stat-animais').textContent = estado.animais.filter((a) => a.disponivel !== false).length;
    $('#stat-saldo').textContent = moeda(saldo);
    $('#stat-posts').textContent = estado.diario.length;
}

/* ------------------------------------------------------------------ animais */
async function carregarAnimais({ silencioso = false } = {}) {
    const lista = $('#lista-animais');
    if (!silencioso) esqueleto(lista);
    try {
        let resposta = await fetchAutenticado('/animal/admin');
        // Servidor ainda na versão antiga (sem /animal/admin): ele devolvia a lista completa em /animal
        if ([403, 404, 405].includes(resposta.status)) resposta = await fetchAutenticado('/animal');
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível carregar os animais.'); return; }
        estado.animais = await resposta.json();
        renderAnimais();
    } catch (erro) {
        erroDeRede(erro);
    }
}

function renderAnimais() {
    const lista = $('#lista-animais');
    const busca = $('#pesquisa-animal').value.trim().toLowerCase();
    const situacao = $('#filtro-status-animal').value;
    const itens = estado.animais.filter((a) => {
        const disponivel = a.disponivel !== false;
        const estrela = a.estrelinha === true;
        if (situacao === 'estrelinha') return estrela && (!busca || String(a.nome || '').toLowerCase().includes(busca));
        if (situacao === 'disponivel' && !disponivel) return false;
        if (situacao === 'indisponivel' && (disponivel || estrela)) return false;
        return !busca || String(a.nome || '').toLowerCase().includes(busca);
    });

    if (!itens.length) {
        lista.innerHTML = vazio(estado.animais.length ? 'Nenhum animal encontrado' : 'Nenhum animal cadastrado',
            estado.animais.length ? 'Tente outra busca ou outro filtro.' : 'Clique em "Novo animal" para cadastrar o primeiro.');
        return;
    }

    lista.innerHTML = itens.map((a) => {
        const p = a.prontuario || {};
        const disponivel = a.disponivel !== false;
        const estrela = a.estrelinha === true;
        const vacinas = Array.isArray(p.vacinas) && p.vacinas.length ? p.vacinas.join(', ') : '';
        const chips = [
            p.especie ? `<span class="chip"><i data-lucide="dog"></i>${esc(p.especie)}</span>` : '',
            p.idade ? `<span class="chip"><i data-lucide="cake-slice"></i>${esc(p.idade)}</span>` : '',
            p.castrado === true ? '<span class="chip"><i data-lucide="check"></i>Castrado</span>' : '',
            vacinas ? `<span class="chip"><i data-lucide="syringe"></i>${esc(vacinas)}</span>` : '',
            p.dataEntrada ? `<span class="chip"><i data-lucide="calendar"></i>Entrada ${esc(dataBR(p.dataEntrada))}</span>` : '',
            p.dataSaida ? `<span class="chip"><i data-lucide="calendar-check"></i>Saída ${esc(dataBR(p.dataSaida))}</span>` : ''
        ].join('');
        const nFotos = Array.isArray(p.fotos) ? p.fotos.length : 0;
        const nDocs = Array.isArray(p.documentos) ? p.documentos.length : 0;
        return `
        <article class="item" data-id="${esc(a.id)}">
            <button type="button" class="item-photo" data-act="editar" aria-label="Editar ${esc(a.nome)}">
                <img src="${esc(imgSegura(a.foto))}" alt="Foto de ${esc(a.nome)}" loading="lazy" decoding="async">
            </button>
            <div class="item-body">
                <div class="request-head">
                    <h3>${esc(a.nome)}</h3>
                    ${estrela
                        ? `<button type="button" class="status status--star" data-act="estrelinha" title="Clique para desfazer">⭐ Estrelinha${a.dataEstrelinha ? ' · ' + esc(dataBR(a.dataEstrelinha)) : ''}</button>`
                        : `<button type="button" class="status ${disponivel ? 'status--ok' : 'status--off'}" data-act="status" title="Clique para alterar a situação">${disponivel ? 'Disponível' : 'Adotado / inativo'}</button>`}
                </div>
                ${chips ? `<div class="chips">${chips}</div>` : ''}
                ${p.adotante ? `<p class="item-text"><strong>Adotante:</strong> ${esc(p.adotante)}</p>` : ''}
                ${p.info ? `<p class="item-text">${esc(p.info)}</p>` : ''}
            </div>
            <div class="item-actions">
                <button type="button" class="icon-btn" data-act="editar" title="Editar nome e foto" aria-label="Editar nome e foto"><i data-lucide="pencil"></i></button>
                <button type="button" class="icon-btn icon-btn--green" data-act="prontuario" title="Prontuário" aria-label="Prontuário"><i data-lucide="stethoscope"></i></button>
                <button type="button" class="icon-btn" data-act="fotos" title="Fotos (${nFotos})" aria-label="Fotos"><i data-lucide="images"></i></button>
                <button type="button" class="icon-btn icon-btn--violet" data-act="docs" title="Documentos (${nDocs})" aria-label="Documentos"><i data-lucide="file-text"></i></button>
                <button type="button" class="icon-btn icon-btn--star" data-act="estrelinha" title="${estrela ? 'Desfazer estrelinha' : 'Marcar como estrelinha'}" aria-label="Estrelinha"><i data-lucide="star"></i></button>
                <button type="button" class="icon-btn icon-btn--amber" data-act="imprimir" title="Imprimir prontuário" aria-label="Imprimir prontuário"><i data-lucide="printer"></i></button>
                <button type="button" class="icon-btn icon-btn--danger" data-act="excluir" title="Excluir" aria-label="Excluir"><i data-lucide="trash-2"></i></button>
            </div>
        </article>`;
    }).join('');
    icones();
}

function animalDoCartao(el) {
    const id = el.closest('[data-id]')?.dataset.id;
    return estado.animais.find((a) => String(a.id) === id);
}

function iniciarAnimais() {
    $('#pesquisa-animal').addEventListener('input', renderAnimais);
    $('#filtro-status-animal').addEventListener('change', renderAnimais);
    $('#btnAddAnimal').addEventListener('click', () => abrirModalAnimal(null));

    $('#lista-animais').addEventListener('click', (e) => {
        const alvo = e.target.closest('[data-act]');
        if (!alvo) return;
        const animal = animalDoCartao(alvo);
        if (!animal) return;
        ({
            editar: () => abrirModalAnimal(animal),
            status: () => alternarStatusAnimal(animal),
            estrelinha: () => alternarEstrelinha(animal),
            prontuario: () => abrirModalProntuario(animal),
            fotos: () => abrirModalFotos(animal),
            docs: () => abrirModalDocumentos(animal),
            imprimir: () => imprimirProntuario(animal),
            excluir: () => excluirAnimal(animal)
        })[alvo.dataset.act]?.();
    });

    $('#form-registro-animal').addEventListener('submit', salvarAnimal);
    $('#edita-foto').addEventListener('change', (e) => {
        const arquivo = e.target.files[0];
        if (arquivo) $('#preview-foto-atual').src = URL.createObjectURL(arquivo);
    });
    $('#form-prontuario').addEventListener('submit', salvarProntuario);
    $('#btn-add-foto').addEventListener('click', adicionarFoto);
    $('#btn-add-doc').addEventListener('click', adicionarDocumentoProntuario);
    $('#container-fotos').addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) return removerFoto(Number(rm.dataset.rm));
        const img = e.target.closest('[data-ver]');
        if (img) abrirLightbox(midia.fotos.map((src) => ({ src })), Number(img.dataset.ver), 'Fotos do prontuário');
    });
    $('#container-documentos').addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) removerDocumento(Number(rm.dataset.rm));
    });
}

function abrirModalAnimal(animal) {
    $('#edita-animal-id').value = animal ? animal.id : '';
    $('#dlg-animal-titulo').textContent = animal ? 'Editar animal' : 'Novo animal';
    $('#edita-nome').value = animal ? animal.nome : '';
    $('#edita-foto').value = '';
    $('#foto-opcional').textContent = animal ? '(deixe em branco para manter a atual)' : '(opcional)';
    $('#preview-foto-atual').src = animal ? imgSegura(animal.foto) : PLACEHOLDER;
    abrirDialogo($('#dlg-animal'));
    setTimeout(() => $('#edita-nome').focus(), 60);
}

async function salvarAnimal(e) {
    e.preventDefault();
    const id = $('#edita-animal-id').value;
    const nome = $('#edita-nome').value.trim().toUpperCase(); // o cadastro da Arca é em maiúsculas
    if (!nome) { toast('Informe o nome do animal.', 'erro'); return; }

    await comBotao($('#btn-salvar-animal'), 'Salvando...', async () => {
        const dados = { nome };
        const arquivo = $('#edita-foto').files[0];
        // A foto só é enviada quando uma nova foi escolhida (antes o endereço do placeholder era gravado como foto)
        if (arquivo) dados.foto = await comprimirImagem(arquivo, 1080, 0.8);
        if (!id) dados.disponivel = true;

        const resposta = await enviarJson(id ? `/animal/${id}` : '/animal/create', id ? 'PUT' : 'POST', dados);
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível salvar o animal.'); return; }
        $('#dlg-animal').close();
        toast(id ? 'Animal atualizado.' : 'Animal cadastrado.');
        carregarAnimais({ silencioso: true });
    });
}

async function alternarStatusAnimal(animal) {
    const novo = animal.disponivel === false; // se estava indisponível, passa a disponível
    const ok = await confirmar({
        titulo: 'Alterar situação',
        texto: `Marcar ${animal.nome} como ${novo ? 'disponível para adoção' : 'adotado / inativo'}? ${novo ? 'O animal volta a aparecer no site.' : 'O animal deixa de aparecer no site.'}`,
        rotulo: 'Confirmar', perigo: false
    });
    if (!ok) return;
    try {
        const resposta = await enviarJson(`/animal/${animal.id}`, 'PUT', { disponivel: novo });
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível alterar a situação.'); return; }
        toast('Situação atualizada.');
        carregarAnimais({ silencioso: true });
    } catch (erro) { erroDeRede(erro); }
}

async function alternarEstrelinha(animal) {
    const virar = animal.estrelinha !== true;
    const ok = await confirmar({
        titulo: virar ? 'Marcar como estrelinha' : 'Desfazer estrelinha',
        texto: virar
            ? `Marcar ${animal.nome} como estrelinha? Ela deixa de aparecer para adoção, não recebe mais solicitações e o prontuário continua guardado com a indicação.`
            : `Desfazer a marcação de estrelinha de ${animal.nome}? Ela continuará indisponível até você marcá-la como disponível.`,
        rotulo: 'Confirmar', perigo: false
    });
    if (!ok) return;
    try {
        const resposta = await enviarJson(`/animal/${animal.id}`, 'PUT',
            virar ? { estrelinha: true } : { estrelinha: false });
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível alterar. O servidor pode estar na versão antiga.'); return; }
        toast(virar ? `${animal.nome} agora é uma estrelinha. ⭐` : 'Marcação desfeita.');
        await carregarAnimais({ silencioso: true });
        let jaTem = false;
        if (virar) {
            try {
                const lista = await (await fetchAutenticado('/animal/estrelinhas')).json();
                jaTem = Array.isArray(lista) && lista.some((e) => String(e.nome || '').toUpperCase() === String(animal.nome).toUpperCase());
            } catch (e) { /* sem a lista, oferece a homenagem mesmo assim */ }
        }
        if (virar && !jaTem) {
            const criar = await confirmar({
                titulo: 'Criar homenagem?',
                texto: `Quer também criar a homenagem de ${animal.nome} na página "Estrelinhas" do site, com a foto dela?`,
                rotulo: 'Criar homenagem', perigo: false
            });
            if (criar) {
                const r = await enviarJson('/animal/estrelinha', 'POST', {
                    nome: String(animal.nome).toUpperCase(),
                    descricao: (animal.prontuario && animal.prontuario.info) || '',
                    foto: ehDataUrl(animal.foto || '') ? animal.foto : null
                });
                if (!r.ok) { await falhou(r, 'Não foi possível criar a homenagem.'); return; }
                toast('Homenagem criada.');
                if (document.querySelector('#lista-estrelinhas')) carregarEstrelinhas();
            }
        }
    } catch (erro) { erroDeRede(erro); }
}

async function excluirAnimal(animal) {
    const ok = await confirmar({
        titulo: 'Excluir animal',
        texto: `Apagar ${animal.nome}, o prontuário e as solicitações ligadas a ele? Esta ação não pode ser desfeita.`
    });
    if (!ok) return;
    try {
        const resposta = await fetchAutenticado(`/animal/${animal.id}`, { method: 'DELETE' });
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível excluir o animal.'); return; }
        toast('Animal excluído.');
        carregarAnimais({ silencioso: true });
        carregarSolicitacoes({ silencioso: true });
    } catch (erro) { erroDeRede(erro); }
}

/* ---- prontuário */
async function abrirModalProntuario(animal) {
    try {
        const resposta = await fetchAutenticado(`/animal/prontuario/${animal.id}`);
        const form = $('#form-prontuario');
        form.reset();
        $('#modal-animal-id').value = animal.id;
        $('#dlg-prontuario-titulo').textContent = `Prontuário — ${animal.nome}${animal.estrelinha ? ' ⭐ (estrelinha)' : ''}`;

        if (resposta.ok) {
            const p = await resposta.json();
            $('#modal-especie').value = p.especie || '';
            $('#modal-idade').value = p.idade || '';
            $('#modal-peso').value = p.peso ?? '';
            $('#modal-castrado').value = p.castrado == null ? '' : String(p.castrado);
            $('#modal-vacinado').value = p.vacinado == null ? '' : String(p.vacinado);
            $('#modal-vacinas').value = Array.isArray(p.vacinas) ? p.vacinas.join(', ') : '';
            $('#modal-entrada').value = p.dataEntrada || '';
            $('#modal-saida').value = p.dataSaida || '';
            $('#modal-adotante').value = p.adotante || '';
            $('#modal-info').value = p.info || '';
        } else if (resposta.status !== 404) { // 404 = ainda não tem prontuário: formulário em branco
            await falhou(resposta, 'Não foi possível abrir o prontuário.');
            return;
        }
        abrirDialogo($('#dlg-prontuario'));
    } catch (erro) { erroDeRede(erro); }
}

async function salvarProntuario(e) {
    e.preventDefault();
    const id = $('#modal-animal-id').value;
    const triestado = (v) => (v === '' ? null : v === 'true'); // "Não informado" não sobrescreve o valor salvo
    const peso = parseFloat($('#modal-peso').value);
    const dados = {
        especie: $('#modal-especie').value.trim(),
        idade: $('#modal-idade').value.trim(),
        peso: Number.isFinite(peso) ? peso : null,
        castrado: triestado($('#modal-castrado').value),
        vacinado: triestado($('#modal-vacinado').value),
        vacinas: $('#modal-vacinas').value.split(',').map((v) => v.trim()).filter(Boolean),
        info: $('#modal-info').value.trim(),
        dataEntrada: $('#modal-entrada').value,
        dataSaida: $('#modal-saida').value,
        adotante: $('#modal-adotante').value.trim()
    };
    await comBotao($('#btn-salvar-prontuario'), 'Salvando...', async () => {
        const resposta = await enviarJson(`/animal/prontuario/${id}`, 'PUT', dados);
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível salvar o prontuário.'); return; }
        $('#dlg-prontuario').close();
        toast('Prontuário salvo.');
        carregarAnimais({ silencioso: true });
    });
}

/* ---- fotos e documentos do prontuário */
const midia = { animal: null, fotos: [], docs: [] };

async function carregarMidia(animal) {
    midia.animal = animal;
    const resposta = await fetchAutenticado(`/animal/prontuario/${animal.id}`);
    if (resposta.ok) {
        const p = await resposta.json();
        midia.fotos = Array.isArray(p.fotos) ? p.fotos : [];
        midia.docs = Array.isArray(p.documentos) ? p.documentos : [];
        return true;
    }
    if (resposta.status === 404) { midia.fotos = []; midia.docs = []; return true; } // o prontuário é criado ao anexar
    await falhou(resposta, 'Não foi possível carregar os anexos.');
    return false;
}

async function salvarMidia(parcial) {
    const resposta = await enviarJson(`/animal/prontuario/${midia.animal.id}`, 'PUT', parcial);
    if (!resposta.ok) { await falhou(resposta, 'Não foi possível salvar as alterações.'); return false; }
    carregarAnimais({ silencioso: true });
    return true;
}

async function abrirModalFotos(animal) {
    try {
        if (!(await carregarMidia(animal))) return;
        $('#dlg-fotos-titulo').textContent = `Fotos — ${animal.nome}`;
        $('#input-nova-foto').value = '';
        renderizarFotos();
        abrirDialogo($('#dlg-fotos'));
    } catch (erro) { erroDeRede(erro); }
}

function renderizarFotos() {
    const grade = $('#container-fotos');
    if (!midia.fotos.length) { grade.innerHTML = '<p class="empty">Nenhuma foto anexada.</p>'; return; }
    grade.innerHTML = midia.fotos.map((src, i) => `
        <div class="photo-cell">
            <img src="${esc(imgSegura(src))}" alt="Foto ${i + 1}" data-ver="${i}" loading="lazy">
            <button type="button" class="x" data-rm="${i}" aria-label="Remover foto ${i + 1}"><i data-lucide="x"></i></button>
        </div>`).join('');
    icones();
}

async function adicionarFoto() {
    const arquivo = $('#input-nova-foto').files[0];
    if (!arquivo) { toast('Selecione uma imagem primeiro.', 'erro'); return; }
    await comBotao($('#btn-add-foto'), 'Enviando...', async () => {
        const nova = await comprimirImagem(arquivo, 1280, 0.8);
        const lista = [...midia.fotos, nova];
        if (await salvarMidia({ fotos: lista })) {
            midia.fotos = lista;
            $('#input-nova-foto').value = '';
            renderizarFotos();
            toast('Foto adicionada.');
        }
    });
}

async function removerFoto(indice) {
    if (!(await confirmar({ titulo: 'Remover foto', texto: 'Remover esta foto do prontuário?', rotulo: 'Remover' }))) return;
    const lista = midia.fotos.filter((_, i) => i !== indice);
    try {
        if (await salvarMidia({ fotos: lista })) { midia.fotos = lista; renderizarFotos(); toast('Foto removida.'); }
    } catch (erro) { erroDeRede(erro); }
}

async function abrirModalDocumentos(animal) {
    try {
        if (!(await carregarMidia(animal))) return;
        $('#dlg-docs-titulo').textContent = `Documentos — ${animal.nome}`;
        $('#input-novo-doc-prontuario').value = '';
        renderizarDocumentos();
        abrirDialogo($('#dlg-documentos'));
    } catch (erro) { erroDeRede(erro); }
}

function linhaArquivo({ nome, href, arquivo, onRemoverAttr }) {
    const pdf = ehPdf(arquivo);
    return `
    <div class="list-row">
        <div class="meta">
            <span class="file-ico ${pdf ? 'file-ico--pdf' : 'file-ico--img'}"><i data-lucide="${pdf ? 'file-text' : 'image'}"></i></span>
            <span>${esc(nome)}</span>
        </div>
        <div class="acoes">
            <a class="icon-btn" href="${esc(href)}" download="${esc(nome)}.${extensaoDe(arquivo)}" title="Baixar" aria-label="Baixar ${esc(nome)}"><i data-lucide="download"></i></a>
            <button type="button" class="icon-btn icon-btn--danger" ${onRemoverAttr} title="Excluir" aria-label="Excluir ${esc(nome)}"><i data-lucide="trash-2"></i></button>
        </div>
    </div>`;
}

function renderizarDocumentos() {
    const c = $('#container-documentos');
    const validos = midia.docs.map((d, i) => ({ d, i })).filter(({ d }) => ehDataUrl(d));
    if (!validos.length) { c.innerHTML = '<p class="empty">Nenhum documento anexado.</p>'; return; }
    c.innerHTML = validos.map(({ d, i }) => linhaArquivo({ nome: `Documento ${i + 1}`, href: d, arquivo: d, onRemoverAttr: `data-rm="${i}"` })).join('');
    icones();
}

async function adicionarDocumentoProntuario() {
    const arquivo = $('#input-novo-doc-prontuario').files[0];
    if (!arquivo) { toast('Selecione um arquivo primeiro.', 'erro'); return; }
    await comBotao($('#btn-add-doc'), 'Enviando...', async () => {
        const doc = await lerArquivo(arquivo);
        const lista = [...midia.docs, doc];
        if (await salvarMidia({ documentos: lista })) {
            midia.docs = lista;
            $('#input-novo-doc-prontuario').value = '';
            renderizarDocumentos();
            toast('Documento anexado.');
        }
    });
}

async function removerDocumento(indice) {
    if (!(await confirmar({ titulo: 'Excluir documento', texto: 'Excluir este documento do prontuário?' }))) return;
    const lista = midia.docs.filter((_, i) => i !== indice);
    try {
        if (await salvarMidia({ documentos: lista })) { midia.docs = lista; renderizarDocumentos(); toast('Documento excluído.'); }
    } catch (erro) { erroDeRede(erro); }
}

/* ---- impressão do prontuário */
function imprimirProntuario(animal) {
    const p = animal.prontuario || {};
    const foto = imgSegura(animal.foto);
    const fotoHtml = foto !== PLACEHOLDER
        ? `<img src="${esc(foto)}" alt="Foto do animal" class="animal-foto">`
        : '<div class="sem-foto">Sem foto registrada</div>';
    const vacinas = Array.isArray(p.vacinas) && p.vacinas.length ? p.vacinas.join(', ') : 'Nenhuma registrada';
    const docs = (Array.isArray(p.documentos) ? p.documentos : []).filter(ehDataUrl);

    let anexos = '';
    if (docs.length) {
        anexos += '<div class="page-break"></div><div class="header"><h2>DOCUMENTOS ANEXADOS</h2></div>';
        docs.forEach((d, i) => {
            anexos += ehPdf(d)
                ? `<div class="anexo-pdf"><p><strong>Anexo ${i + 1} — arquivo PDF</strong></p><p><em>O navegador não imprime PDFs por esta tela. Baixe o arquivo na aba "Documentos" do animal.</em></p></div>`
                : `<div class="anexo-img"><p><strong>Anexo ${i + 1}</strong></p><img src="${esc(d)}" alt="Anexo ${i + 1}"></div>`;
        });
    }

    const janela = window.open('', '_blank', 'width=800,height=800');
    if (!janela) { toast('Seu navegador bloqueou a janela de impressão. Permita pop-ups para este site.', 'erro'); return; }
    const dado = (rotulo, valor, cheio = false) =>
        `<div class="info-group${cheio ? ' full' : ''}"><div class="label">${rotulo}</div><div class="value">${valor}</div></div>`;

    janela.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Prontuário - ${esc(animal.nome)}</title>
    <style>
      body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;padding:30px;color:#333;line-height:1.6}
      .header{text-align:center;border-bottom:2px solid #2c3e50;padding-bottom:15px;margin-bottom:30px}
      .header h1{margin:0;color:#2c3e50;text-transform:uppercase;font-size:26px}.header h2{margin:0;color:#2c3e50;font-size:20px}
      .header p{margin:5px 0 0;font-size:16px;color:#7f8c8d}
      .content{display:flex;gap:30px;align-items:flex-start}.foto-column{flex:0 0 250px;text-align:center}
      .animal-foto{max-width:100%;max-height:300px;border-radius:12px;border:2px solid #ecf0f1;object-fit:cover}
      .sem-foto{width:250px;height:250px;background:#ecf0f1;display:flex;align-items:center;justify-content:center;border-radius:12px;color:#95a5a6}
      .info-column{flex:1;display:grid;grid-template-columns:1fr 1fr;gap:15px}
      .info-group{background:#f9f9f9;padding:10px 15px;border-radius:8px;border:1px solid #eee}.info-group.full{grid-column:1/-1}
      .label{font-size:11px;text-transform:uppercase;color:#7f8c8d;font-weight:bold;letter-spacing:.5px}
      .value{font-size:15px;color:#2c3e50;margin-top:4px;font-weight:500}
      .page-break{page-break-before:always;margin-top:50px}.anexo-img{margin-bottom:40px;text-align:center;page-break-inside:avoid}
      .anexo-img img{max-width:100%;max-height:900px;border:1px solid #bdc3c7;border-radius:8px}
      .anexo-pdf{background:#fdfae3;padding:15px;border:1px solid #f1c40f;border-radius:8px;text-align:center;margin-bottom:20px;color:#8a6d3b}
      .footer{margin-top:50px;text-align:center;font-size:12px;color:#95a5a6;border-top:1px solid #eee;padding-top:20px}
      @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    </style></head><body>
    <div class="header"><h1>ARCA DE NOÉ</h1><p>Prontuário Médico Veterinário</p></div>
    <div class="content"><div class="foto-column">${fotoHtml}</div><div class="info-column">
      ${animal.estrelinha ? dado('Situação', '⭐ Estrelinha' + (animal.dataEstrelinha ? ' — ' + esc(dataBR(animal.dataEstrelinha)) : ''), true) : ''}
      ${dado('Nome do animal', esc(animal.nome), true)}
      ${dado('Espécie', esc(p.especie || 'Não informada'))}
      ${dado('Idade estimada', esc(p.idade || 'Não informada'))}
      ${dado('Peso', p.peso ? esc(p.peso) + ' kg' : 'Não informado')}
      ${dado('Status reprodutivo', p.castrado === true ? 'Castrado' : p.castrado === false ? 'Não castrado' : 'Não informado')}
      ${dado('Data de entrada', p.dataEntrada ? esc(dataBR(p.dataEntrada)) : 'Não informada')}
      ${dado('Data de saída', p.dataSaida ? esc(dataBR(p.dataSaida)) : '-')}
      ${dado('Histórico de vacinas', esc(vacinas), true)}
      ${dado('Informações adicionais / histórico clínico', p.info ? esc(p.info).replace(/\n/g, '<br>') : 'Nenhuma observação.', true)}
      ${dado('Dados do adotante (se aplicável)', esc(p.adotante || 'Sem registro de adotante.'), true)}
    </div></div>
    ${anexos}
    <div class="footer"><p>Documento gerado em ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')} — Sistema de Gestão Arca de Noé</p></div>
    </body></html>`);
    janela.document.close();
    // Espera as imagens anexadas carregarem antes de abrir a impressão
    setTimeout(() => { janela.focus(); janela.print(); }, 1000);
}

/* ------------------------------------------------------------------ dia-a-dia */
async function carregarDiarioAdmin({ silencioso = false } = {}) {
    const lista = $('#lista-diario');
    if (!silencioso) esqueleto(lista);
    try {
        const resposta = await fetchAutenticado('/diario');
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível carregar o Dia-a-Dia.'); return; }
        estado.diario = (await resposta.json()).slice().sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
        renderDiario();
    } catch (erro) { erroDeRede(erro); }
}

function fotosDoPost(post) {
    if (Array.isArray(post.foto)) return post.foto.map(imgSegura).filter((f) => f !== PLACEHOLDER);
    if (typeof post.foto === 'string') { const f = imgSegura(post.foto); return f === PLACEHOLDER ? [] : [f]; }
    return [];
}

function videoSeguro(src) {
    if (typeof src !== 'string') return '';
    const url = src.trim();
    // Vídeos enviados ficam no servidor da API, que devolve só o caminho
    if (url.startsWith('/diario/videos/')) return API_URL + url;
    return /^data:video\/[a-z0-9.+-]+;base64,/i.test(url) || /^https:\/\//i.test(url) || /^\/?assets\//i.test(url)
        ? url
        : '';
}

function videosDoPost(post) {
    const videos = Array.isArray(post.video) ? post.video : [post.video];
    return videos.map(videoSeguro).filter(Boolean);
}


function renderDiario() {
    const lista = $('#lista-diario');
    if (!estado.diario.length) { lista.innerHTML = vazio('Nenhuma publicação ainda', 'Use o formulário acima para publicar a primeira rotina.'); return; }
    lista.innerHTML = estado.diario.map((post) => {
        const fotos = fotosDoPost(post);
        const videos = videosDoPost(post);
        const totalMidias = fotos.length + videos.length;
        const fotosHtml = fotos.map((src, indice) => `
            <button type="button" class="item-photo" data-act="ver" data-indice-foto="${indice}"
                aria-label="Ver foto ${indice + 1} da publicação">
                <img src="${esc(src)}" alt="Foto ${indice + 1} da publicação" loading="lazy" decoding="async">
                ${indice === 0 && totalMidias > 1 ? `<span class="item-tag">${totalMidias} mídias</span>` : ''}
            </button>`).join('');
        const videosHtml = videos.map((src, indice) => `
            <video class="diario-video" controls playsinline preload="metadata"
                aria-label="Vídeo ${indice + 1} da publicação" src="${esc(src)}"></video>`).join('');
        return `
        <article class="item" data-id="${esc(post.id)}">
            <div class="diario-media">
                ${fotosHtml}${videosHtml}
                ${totalMidias ? '' : `<div class="item-photo"><img src="${PLACEHOLDER}" alt="Publicação sem mídia"></div>`}
            </div>
            <div class="item-body">
                ${post.data ? `<span class="status status--info" style="align-self:flex-start">${esc(dataBR(post.data))}</span>` : ''}
                <p class="item-text">${esc(post.descricao || '')}</p>
            </div>
            <div class="item-actions">
                ${fotos.length ? `<button type="button" class="btn btn-ghost btn-sm grow" data-act="ver"><i data-lucide="eye"></i> Ver ${fotos.length} foto(s)</button>` : ''}
                <button type="button" class="icon-btn icon-btn--danger" data-act="excluir" title="Apagar publicação" aria-label="Apagar publicação"><i data-lucide="trash-2"></i></button>
            </div>
        </article>`;
    }).join('');
    icones();
}

function iniciarDiario() {
    $('#data').value = hojeISO();
    $('#form-diario').addEventListener('submit', publicarDiario);
    $('#midias-diario').addEventListener('change', (e) => mostrarPreviewsDiario(Array.from(e.target.files)));
    $('#lista-diario').addEventListener('click', async (e) => {
        const alvo = e.target.closest('[data-act]');
        if (!alvo) return;
        const post = estado.diario.find((p) => String(p.id) === alvo.closest('[data-id]').dataset.id);
        if (!post) return;
        if (alvo.dataset.act === 'ver') {
            const fotos = fotosDoPost(post);
            const indice = Number(alvo.dataset.indiceFoto) || 0;
            abrirLightbox(fotos.map((src) => ({ src, legenda: post.descricao || '' })), indice, post.data ? `Rotina — ${dataBR(post.data)}` : 'Rotina');
        } else if (await confirmar({ titulo: 'Apagar publicação', texto: 'Apagar esta publicação e as mídias dela? Ela sai do site.' })) {
            try {
                const resposta = await fetchAutenticado(`/diario/${post.id}`, { method: 'DELETE' });
                if (!resposta.ok) { await falhou(resposta, 'Não foi possível apagar a publicação.'); return; }
                toast('Publicação apagada.');
                carregarDiarioAdmin({ silencioso: true });
            } catch (erro) { erroDeRede(erro); }
        }
    });
}

let previewsDiarioUrls = [];

function limparPreviewsDiario() {
    previewsDiarioUrls.forEach((url) => URL.revokeObjectURL(url));
    previewsDiarioUrls = [];
    $('#previews-diario').replaceChildren();
}

function mostrarPreviewsDiario(arquivos) {
    limparPreviewsDiario();
    const caixa = $('#previews-diario');
    arquivos.forEach((arquivo) => {
        const url = URL.createObjectURL(arquivo);
        previewsDiarioUrls.push(url);
        if (arquivo.type.startsWith('video/')) {
            const video = document.createElement('video');
            video.controls = true;
            video.playsInline = true;
            video.preload = 'metadata';
            video.src = url;
            video.setAttribute('aria-label', `Prévia de ${arquivo.name}`);
            caixa.appendChild(video);
        } else {
            const img = document.createElement('img');
            img.alt = arquivo.name;
            img.src = url;
            caixa.appendChild(img);
        }
    });
}

/* ------------------------------------------------------------------ envio de vídeo com progresso */
const avisarSaida = (e) => { e.preventDefault(); e.returnValue = ''; };

function mostrarProgresso(pct, posicao) {
    const enviado = pct >= 100;
    $('#envio-titulo').textContent = enviado ? 'Processando vídeo' : 'Enviando vídeo';
    $('#envio-pct').textContent = `${pct}%`;
    $('#envio-barra').value = pct;
    $('#envio-barra').classList.toggle('processando', enviado);
    $('#envio-texto').textContent = `${posicao}${enviado
        ? 'Vídeo recebido. O servidor está comprimindo, o que pode levar alguns minutos.'
        : 'Não feche esta página.'}`;
}

// fetch não informa o progresso do envio; por isso o vídeo vai por XMLHttpRequest
function enviarVideo(endpoint, corpo, posicao = '') {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${API_URL}${endpoint}`);
        const token = localStorage.getItem('jwt_token');
        if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        const encerrar = () => {
            window.removeEventListener('beforeunload', avisarSaida);
            $('#dlg-envio').close();
        };
        xhr.upload.onprogress = (e) => {
            // 100% só quando o envio termina de fato (evento load abaixo)
            if (e.lengthComputable) mostrarProgresso(Math.min(99, Math.floor((e.loaded / e.total) * 100)), posicao);
        };
        xhr.upload.onload = () => mostrarProgresso(100, posicao);
        xhr.onload = () => {
            encerrar();
            if (xhr.status === 401) encerrarSessao('Sua sessão expirou. Entre novamente.');
            resolve(new Response(xhr.responseText || null, { status: xhr.status }));
        };
        xhr.onerror = xhr.onabort = () => { encerrar(); reject(new TypeError('Falha no envio do vídeo')); };
        mostrarProgresso(0, posicao);
        abrirDialogo($('#dlg-envio'));
        window.addEventListener('beforeunload', avisarSaida);
        xhr.send(corpo);
    });
}

const TAMANHO_MAXIMO_VIDEO = 500 * 1024 * 1024; // mesmo limite do servidor

async function publicarDiario(e) {
    e.preventDefault();
    const descricao = $('#descricao-atividade').value.trim();
    const data = $('#data').value || hojeISO();
    const arquivos = Array.from($('#midias-diario').files);
    const fotosArquivo = arquivos.filter((arquivo) => arquivo.type.startsWith('image/'));
    const videosArquivo = arquivos.filter((arquivo) => arquivo.type.startsWith('video/'));
    if (!descricao) { toast('Escreva uma descrição para a rotina.', 'erro'); return; }
    if (!arquivos.length) { toast('Selecione ao menos uma foto ou vídeo.', 'erro'); return; }
    if (fotosArquivo.length + videosArquivo.length !== arquivos.length) {
        toast('Selecione apenas arquivos de imagem ou vídeo.', 'erro');
        return;
    }

    if (videosArquivo.some((arquivo) => arquivo.size > TAMANHO_MAXIMO_VIDEO)) {
        toast('Cada vídeo pode ter no máximo 500 MB.', 'erro');
        return;
    }

    await comBotao($('#btn-publicar'), 'Publicando...', async () => {
        const fotos = [];
        for (const arquivo of fotosArquivo) fotos.push(await comprimirImagem(arquivo, 1080, 0.7));
        const post = { foto: fotos, descricao, data };

        // Vídeos vão como arquivo (multipart): o primeiro cria a publicação, os demais são anexados a ela
        const [primeiroVideo, ...outrosVideos] = videosArquivo;
        let resposta;
        try {
            if (primeiroVideo) {
                const corpo = new FormData();
                corpo.append('diario', new Blob([JSON.stringify(post)], { type: 'application/json' }));
                corpo.append('video', primeiroVideo);
                resposta = await enviarVideo('/diario/create', corpo, outrosVideos.length ? `Vídeo 1 de ${videosArquivo.length}. ` : '');
            } else {
                resposta = await enviarJson('/diario/create', 'POST', post);
            }
        } catch (erro) {
            if (!primeiroVideo) throw erro;
            // A conexão pode cair enquanto o servidor ainda comprime o vídeo
            console.error(erro);
            toast('A conexão caiu durante o envio. Antes de tentar de novo, aguarde alguns minutos e veja se a publicação apareceu.', 'erro');
            carregarDiarioAdmin({ silencioso: true });
            return;
        }
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível publicar a rotina.'); return; }

        let falhas = 0;
        if (outrosVideos.length) {
            const { id } = await resposta.json();
            for (const [indice, arquivo] of outrosVideos.entries()) {
                const corpo = new FormData();
                corpo.append('video', arquivo);
                try {
                    const anexo = await enviarVideo(`/diario/${id}/video`, corpo, `Vídeo ${indice + 2} de ${videosArquivo.length}. `);
                    if (!anexo.ok) falhas++;
                } catch (erro) {
                    console.error(erro);
                    falhas++;
                }
            }
        }
        $('#form-diario').reset();
        $('#data').value = hojeISO();
        limparPreviewsDiario();
        if (falhas) toast(`Rotina publicada, mas ${falhas} vídeo(s) não foram enviados.`, 'erro');
        else toast('Rotina publicada no site!');
        carregarDiarioAdmin({ silencioso: true });
    });
}

/* ------------------------------------------------------------------ solicitações */
async function carregarSolicitacoes({ silencioso = false } = {}) {
    const lista = $('#lista-solicitacoes');
    if (!silencioso) esqueleto(lista);
    try {
        const resposta = await fetchAutenticado('/animal/solicitacoes');
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível carregar as solicitações.'); return; }
        estado.solicitacoes = (await resposta.json()).slice().sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
        const badge = $('#badge-contador-solicitacoes');
        badge.textContent = estado.solicitacoes.length;
        badge.hidden = estado.solicitacoes.length === 0;
        renderSolicitacoes();
    } catch (erro) { erroDeRede(erro); }
}

function renderSolicitacoes() {
    const lista = $('#lista-solicitacoes');
    const filtro = estado.filtroSolicitacoes;
    const itens = estado.solicitacoes.filter((s) => filtro === 'todas' || s.tipo === filtro);
    if (!itens.length) {
        lista.innerHTML = vazio('Nenhuma solicitação', filtro === 'todas' ? 'Quando alguém pedir para adotar ou apadrinhar pelo site, aparece aqui.' : 'Nenhum pedido deste tipo.');
        return;
    }
    lista.innerHTML = itens.map((s) => {
        const digitos = soDigitos(s.telefone);
        const wa = digitos.length >= 10 ? `https://wa.me/${digitos.length <= 11 ? '55' + digitos : digitos}` : '';
        const adocao = s.tipo === 'Adoção';
        return `
        <article class="item" data-id="${esc(s.id)}">
            <div class="item-body">
                <div class="request-head">
                    <span class="status ${adocao ? 'status--info' : 'status--amber'}">${esc(s.tipo || 'Pedido')}</span>
                    <span class="chip"><i data-lucide="paw-print"></i>${esc(s.animal ? nomeBonito(s.animal.nome) : 'Animal removido')}</span>
                </div>
                <h3>${esc(s.nome)}</h3>
                <div class="request-lines">
                    <div><i data-lucide="mail"></i>${s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : '—'}</div>
                    <div><i data-lucide="phone"></i>${wa ? `<a href="${esc(wa)}" target="_blank" rel="noopener">${esc(s.telefone)}</a>` : esc(s.telefone || '—')}</div>
                    ${s.endereco ? `<div><i data-lucide="map-pin"></i>${esc(s.endereco)}</div>` : ''}
                </div>
            </div>
            <div class="item-actions">
                ${wa ? `<a class="btn btn-primary btn-sm grow" href="${esc(wa)}" target="_blank" rel="noopener"><i data-lucide="message-circle"></i> Responder no WhatsApp</a>` : ''}
                <button type="button" class="icon-btn icon-btn--danger" data-act="excluir" title="Excluir solicitação" aria-label="Excluir solicitação"><i data-lucide="trash-2"></i></button>
            </div>
        </article>`;
    }).join('');
    icones();
}

function nomeBonito(nome) {
    return String(nome ?? '').trim().toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
}

function iniciarSolicitacoes() {
    $('#filtro-solicitacoes').addEventListener('click', (e) => {
        const aba = e.target.closest('[data-filtro]');
        if (!aba) return;
        estado.filtroSolicitacoes = aba.dataset.filtro;
        $$('#filtro-solicitacoes .tab').forEach((t) => t.classList.toggle('active', t === aba));
        renderSolicitacoes();
    });
    $('#lista-solicitacoes').addEventListener('click', async (e) => {
        const alvo = e.target.closest('[data-act="excluir"]');
        if (!alvo) return;
        const id = alvo.closest('[data-id]').dataset.id;
        if (!(await confirmar({ titulo: 'Excluir solicitação', texto: 'Apagar esta solicitação? Faça isso depois de responder a pessoa.' }))) return;
        try {
            const resposta = await fetchAutenticado(`/animal/solicitacoes/${id}`, { method: 'DELETE' });
            if (!resposta.ok) { await falhou(resposta, 'Não foi possível excluir a solicitação.'); return; }
            toast('Solicitação excluída.');
            carregarSolicitacoes({ silencioso: true });
        } catch (erro) { erroDeRede(erro); }
    });
}

/* ------------------------------------------------------------------ financeiro */
async function carregarFinanceiro({ silencioso = false } = {}) {
    try {
        const resposta = await fetchAutenticado('/financeiro/lancamentos');
        if (!resposta.ok) { if (!silencioso) await falhou(resposta, 'Não foi possível carregar o financeiro.'); return; }
        estado.lancamentos = (await resposta.json()).map((l) => ({ ...l, data: String(l.data || '').slice(0, 10) }));
        aplicarFiltrosFinanceiros();
    } catch (erro) { if (!silencioso) erroDeRede(erro); }
}

function aplicarFiltrosFinanceiros() {
    const tipo = $('#filtro-tipo-financeiro').value.toUpperCase();
    const mes = $('#filtro-mes-financeiro').value;
    const doMes = estado.lancamentos.filter((l) => !mes || l.data.startsWith(mes));

    let entradas = 0, saidas = 0;
    doMes.forEach((l) => { if (l.tipo === 'ENTRADA') entradas += Number(l.valor) || 0; else if (l.tipo === 'SAIDA') saidas += Number(l.valor) || 0; });
    $('#total-entradas').textContent = moeda(entradas);
    $('#total-saidas').textContent = moeda(saidas);
    $('#saldo-total').textContent = moeda(entradas - saidas);

    const linhas = doMes.filter((l) => tipo === 'TODOS' || l.tipo === tipo).sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id);
    const corpo = $('#tabela-financeiro tbody');
    if (!linhas.length) { corpo.innerHTML = '<tr><td colspan="6" class="vazio">Nenhum lançamento neste período.</td></tr>'; atualizarResumo(); return; }

    corpo.innerHTML = linhas.map((l) => {
        const entrada = l.tipo === 'ENTRADA';
        const comprovante = ehDataUrl(l.comprovante)
            ? `<a class="icon-btn" href="${esc(l.comprovante)}" download="comprovante-${esc(l.data)}.${extensaoDe(l.comprovante)}" title="Baixar comprovante" aria-label="Baixar comprovante"><i data-lucide="download"></i></a>`
            : '<span class="chip">sem anexo</span>';
        return `
        <tr data-id="${esc(l.id)}">
            <td>${esc(dataBR(l.data))}</td>
            <td><strong>${esc(l.descricao)}</strong></td>
            <td><span class="status ${entrada ? 'status--ok' : 'status--off'}">${entrada ? 'Entrada' : 'Saída'}</span></td>
            <td class="num ${entrada ? 'val-in' : 'val-out'}">${entrada ? '+' : '−'} ${esc(moeda(l.valor))}</td>
            <td>${comprovante}</td>
            <td class="acoes"><button type="button" class="icon-btn icon-btn--danger" data-act="excluir" title="Excluir" aria-label="Excluir lançamento"><i data-lucide="trash-2"></i></button></td>
        </tr>`;
    }).join('');
    icones();
    atualizarResumo();
}

function iniciarFinanceiro() {
    $('#filtro-mes-financeiro').value = mesAtualISO();
    $('#filtro-tipo-financeiro').addEventListener('change', aplicarFiltrosFinanceiros);
    $('#filtro-mes-financeiro').addEventListener('change', aplicarFiltrosFinanceiros);
    const alternarTipo = (tipo) => {
        const sel = $('#filtro-tipo-financeiro');
        sel.value = sel.value === tipo ? 'todos' : tipo;
        aplicarFiltrosFinanceiros();
    };
    $('#card-entradas').addEventListener('click', () => alternarTipo('ENTRADA'));
    $('#card-saidas').addEventListener('click', () => alternarTipo('SAIDA'));

    $('#btnNovoLancamento').addEventListener('click', () => {
        $('#form-registro-financeiro').reset();
        $('#fin-data').value = hojeISO();
        abrirDialogo($('#dlg-lancamento'));
        setTimeout(() => $('#fin-valor').focus(), 60);
    });
    $('#form-registro-financeiro').addEventListener('submit', novoLancamento);

    $('#tabela-financeiro tbody').addEventListener('click', async (e) => {
        const alvo = e.target.closest('[data-act="excluir"]');
        if (!alvo) return;
        const id = alvo.closest('[data-id]').dataset.id;
        if (!(await confirmar({ titulo: 'Excluir lançamento', texto: 'Excluir este registro financeiro? Esta ação não pode ser desfeita.' }))) return;
        try {
            const resposta = await fetchAutenticado(`/financeiro/${id}`, { method: 'DELETE' });
            if (!resposta.ok) { await falhou(resposta, 'Não foi possível excluir o lançamento.'); return; }
            toast('Lançamento excluído.');
            carregarFinanceiro({ silencioso: true });
        } catch (erro) { erroDeRede(erro); }
    });
}

async function novoLancamento(e) {
    e.preventDefault();
    const valor = parseFloat($('#fin-valor').value);
    if (!Number.isFinite(valor) || valor <= 0) { toast('O valor informado é inválido.', 'erro'); return; }
    const descricao = $('#fin-descricao').value.trim();
    if (!descricao) { toast('Informe a descrição.', 'erro'); return; }

    await comBotao($('#btn-salvar-lanc'), 'Salvando...', async () => {
        const arquivo = $('#fin-comprovante').files[0];
        const dados = {
            valor, tipo: $('#fin-tipo').value, data: $('#fin-data').value || hojeISO(), descricao,
            comprovante: arquivo ? await lerArquivo(arquivo) : null
        };
        const resposta = await enviarJson('/financeiro/lancamento', 'POST', dados);
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível registrar o lançamento.'); return; }
        $('#dlg-lancamento').close();
        toast('Lançamento registrado.');
        carregarFinanceiro({ silencioso: true });
    });
}

/* ------------------------------------------------------------------ estrelinhas */
async function carregarEstrelinhas() {
    const lista = $('#lista-estrelinhas');
    esqueleto(lista);
    try {
        const resposta = await fetchAutenticado('/animal/estrelinhas');
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível carregar as estrelinhas.'); return; }
        estado.estrelas = await resposta.json();
        if (!estado.estrelas.length) { lista.innerHTML = vazio('Nenhuma estrelinha registrada', 'Use "Nova estrelinha" para criar uma homenagem.'); return; }
        lista.innerHTML = estado.estrelas.map((s) => `
        <article class="item" data-id="${esc(s.id)}">
            <button type="button" class="item-photo" data-act="ver" aria-label="Ampliar foto de ${esc(s.nome)}">
                <img src="${esc(imgSegura(s.foto))}" alt="Foto de ${esc(s.nome)}" loading="lazy" decoding="async">
            </button>
            <div class="item-body">
                <h3>${esc(nomeBonito(s.nome))}</h3>
                ${s.descricao ? `<p class="item-text">${esc(s.descricao)}</p>` : ''}
            </div>
            <div class="item-actions">
                <button type="button" class="btn btn-ghost btn-sm grow" data-act="excluir"><i data-lucide="trash-2"></i> Excluir</button>
            </div>
        </article>`).join('');
        icones();
    } catch (erro) { erroDeRede(erro); }
}

function iniciarEstrelinhas() {
    $('#btn-nova-estrelinha').addEventListener('click', () => {
        $('#form-estrelinha').reset();
        abrirDialogo($('#dlg-estrelinha'));
        setTimeout(() => $('#nome-estrelinha').focus(), 60);
    });
    $('#form-estrelinha').addEventListener('submit', salvarEstrelinha);
    $('#lista-estrelinhas').addEventListener('click', async (e) => {
        const alvo = e.target.closest('[data-act]');
        if (!alvo) return;
        const estrela = estado.estrelas.find((s) => String(s.id) === alvo.closest('[data-id]').dataset.id);
        if (!estrela) return;
        if (alvo.dataset.act === 'ver') {
            abrirLightbox([{ src: imgSegura(estrela.foto), legenda: estrela.descricao || '' }], 0, nomeBonito(estrela.nome));
        } else if (await confirmar({ titulo: 'Excluir homenagem', texto: `Remover ${nomeBonito(estrela.nome)} do memorial? Ela sai do site.` })) {
            try {
                const resposta = await fetchAutenticado(`/animal/estrelinha/${estrela.id}`, { method: 'DELETE' });
                if (!resposta.ok) { await falhou(resposta, 'Não foi possível excluir a homenagem.'); return; }
                toast('Homenagem excluída.');
                carregarEstrelinhas();
            } catch (erro) { erroDeRede(erro); }
        }
    });
}

async function salvarEstrelinha(e) {
    e.preventDefault();
    const nome = $('#nome-estrelinha').value.trim().toUpperCase();
    if (!nome) { toast('Informe o nome do animal.', 'erro'); return; }
    await comBotao($('#btn-salvar-estrela'), 'Salvando...', async () => {
        const arquivo = $('#foto-estrelinha').files[0];
        const dados = { nome, descricao: $('#descricao-estrelinha').value.trim(), foto: arquivo ? await comprimirImagem(arquivo, 1080, 0.8) : null };
        const resposta = await enviarJson('/animal/estrelinha', 'POST', dados);
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível cadastrar a homenagem.'); return; }
        $('#dlg-estrelinha').close();
        toast('Homenagem cadastrada.');
        carregarEstrelinhas();
    });
}

/* ------------------------------------------------------------------ parceiros */
let parceiroEmEdicao = null;

async function carregarParceiros() {
    const lista = $('#lista-parceiros');
    esqueleto(lista);
    try {
        const resposta = await fetchAutenticado('/parceiros');
        if (!resposta.ok) { lista.innerHTML = ''; await falhou(resposta, 'Não foi possível carregar os parceiros.'); return; }
        estado.parceiros = await resposta.json();
        if (!estado.parceiros.length) { lista.innerHTML = vazio('Nenhum parceiro cadastrado', 'Use "Novo parceiro" para adicionar.'); return; }
        lista.innerHTML = estado.parceiros.map((p) => `
        <article class="item" data-id="${esc(p.id)}">
            <div class="item-photo item-photo--logo">
                <img src="${esc(imgSegura(p.foto))}" alt="Logo de ${esc(p.nome)}" loading="lazy" decoding="async">
            </div>
            <div class="item-body">
                <h3>${esc(p.nome)}</h3>
                ${p.contato ? `<p class="item-text">${esc(p.contato)}</p>` : ''}
                ${p.infoAdicional ? `<p class="item-text">${esc(p.infoAdicional)}</p>` : ''}
            </div>
            <div class="item-actions">
                <button type="button" class="btn btn-ghost btn-sm grow" data-act="editar"><i data-lucide="pencil"></i> Editar</button>
                <button type="button" class="icon-btn icon-btn--danger" data-act="excluir" title="Excluir parceiro" aria-label="Excluir parceiro"><i data-lucide="trash-2"></i></button>
            </div>
        </article>`).join('');
        icones();
    } catch (erro) { lista.innerHTML = ''; erroDeRede(erro); }
}

function abrirParceiro(parceiro = null) {
    parceiroEmEdicao = parceiro;
    $('#form-parceiro').reset();
    $('#dlg-parceiro-titulo').textContent = parceiro ? 'Editar parceiro' : 'Novo parceiro';
    $('#nome-parceiro').value = parceiro?.nome || '';
    $('#contato-parceiro').value = parceiro?.contato || '';
    $('#info-parceiro').value = parceiro?.infoAdicional || '';
    $('#dica-foto-parceiro').textContent = parceiro?.foto ? '(deixe vazio para manter a atual)' : '(opcional)';
    abrirDialogo($('#dlg-parceiro'));
    setTimeout(() => $('#nome-parceiro').focus(), 60);
}

function iniciarParceiros() {
    $('#btn-novo-parceiro').addEventListener('click', () => abrirParceiro());
    $('#form-parceiro').addEventListener('submit', salvarParceiro);
    $('#lista-parceiros').addEventListener('click', async (e) => {
        const alvo = e.target.closest('[data-act]');
        if (!alvo) return;
        const parceiro = estado.parceiros.find((p) => String(p.id) === alvo.closest('[data-id]').dataset.id);
        if (!parceiro) return;
        if (alvo.dataset.act === 'editar') {
            abrirParceiro(parceiro);
        } else if (await confirmar({ titulo: 'Excluir parceiro', texto: `Remover ${parceiro.nome} dos parceiros? Ele sai do site.` })) {
            try {
                const resposta = await fetchAutenticado(`/parceiros/deletar/${parceiro.id}`, { method: 'DELETE' });
                if (!resposta.ok) { await falhou(resposta, 'Não foi possível excluir o parceiro.'); return; }
                toast('Parceiro excluído.');
                carregarParceiros();
            } catch (erro) { erroDeRede(erro); }
        }
    });
}

async function salvarParceiro(e) {
    e.preventDefault();
    const nome = $('#nome-parceiro').value.trim();
    if (!nome) { toast('Informe o nome do parceiro.', 'erro'); return; }
    const editando = parceiroEmEdicao;
    await comBotao($('#btn-salvar-parceiro'), 'Salvando...', async () => {
        const arquivo = $('#foto-parceiro').files[0];
        const foto = arquivo ? await comprimirImagem(arquivo, 600, 0.85) : editando?.foto;
        // A API de parceiros recebe campos de formulário (não JSON) e regrava todos na edição
        const corpo = new FormData();
        corpo.append('nome', nome);
        corpo.append('contato', $('#contato-parceiro').value.trim());
        corpo.append('infoAdicional', $('#info-parceiro').value.trim());
        if (foto) corpo.append('foto', foto);
        const resposta = await fetchAutenticado(editando ? `/parceiros/editar/${editando.id}` : '/parceiros/cadastrar',
            { method: editando ? 'PUT' : 'POST', body: corpo });
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível salvar o parceiro.'); return; }
        $('#dlg-parceiro').close();
        toast(editando ? 'Parceiro atualizado.' : 'Parceiro cadastrado.');
        carregarParceiros();
    });
}

/* ------------------------------------------------------------------ documentos gerais */
let documentosLote = [];

async function carregarDocumentosGerais() {
    const c = $('#container-documentos-gerais');
    try {
        const resposta = await fetchAutenticado('/documentos');
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível carregar os documentos.'); return; }
        estado.documentos = await resposta.json();
        if (!estado.documentos.length) { c.innerHTML = vazio('Nenhum documento registrado', 'Envie o estatuto, contratos e atas para guardá-los aqui.'); return; }
        c.innerHTML = estado.documentos.map((d) => linhaArquivo({
            nome: d.nome || `Documento ${d.id}`, href: ehDataUrl(d.arquivo) ? d.arquivo : '#', arquivo: d.arquivo || '',
            onRemoverAttr: `data-id="${esc(d.id)}"`
        })).join('');
        icones();
    } catch (erro) { erroDeRede(erro); }
}

function iniciarDocumentos() {
    $('#input-novos-docs').addEventListener('change', prepararDocumentosLote);
    $('#form-documentos').addEventListener('submit', adicionarDocumentosARCA);
    $('#container-documentos-gerais').addEventListener('click', async (e) => {
        const alvo = e.target.closest('button[data-id]');
        if (!alvo) return;
        if (!(await confirmar({ titulo: 'Excluir documento', texto: 'Excluir este documento? Esta ação não pode ser desfeita.' }))) return;
        try {
            const resposta = await fetchAutenticado(`/documentos/${alvo.dataset.id}`, { method: 'DELETE' });
            if (!resposta.ok) { await falhou(resposta, 'Não foi possível excluir o documento.'); return; }
            toast('Documento excluído.');
            carregarDocumentosGerais();
        } catch (erro) { erroDeRede(erro); }
    });
}

async function adicionarDocumentosARCA(e) {
    e.preventDefault();
    if (!documentosLote.length) { toast('Selecione ao menos um arquivo.', 'erro'); return; }
    if (documentosLote.some((documento) => !documento.nome.trim())) {
        toast('Informe um nome para cada documento.', 'erro');
        return;
    }

    await comBotao($('#btn-upload-doc'), 'Enviando...', async () => {
        const documentos = [];
        for (const documento of documentosLote) {
            documentos.push({
                nome: documento.nome.trim(),
                arquivo: await lerArquivo(documento.arquivo)
            });
        }

        const resposta = await enviarJson('/documentos/lote', 'POST', documentos);
        if (!resposta.ok) { await falhou(resposta, 'Não foi possível salvar os documentos.'); return; }

        const total = documentos.length;
        documentosLote = [];
        $('#form-documentos').reset();
        renderizarNomesDocumentos();
        toast(`${total} documento(s) salvo(s).`);
        await carregarDocumentosGerais();
    });
}

function nomeInicialDocumento(nomeArquivo) {
    const ponto = nomeArquivo.lastIndexOf('.');
    const nome = ponto > 0 ? nomeArquivo.slice(0, ponto) : nomeArquivo;
    return nome.slice(0, 120);
}

function prepararDocumentosLote(e) {
    documentosLote = Array.from(e.target.files, (arquivo) => ({
        arquivo,
        nome: nomeInicialDocumento(arquivo.name)
    }));
    renderizarNomesDocumentos();
}

function renderizarNomesDocumentos() {
    const lista = $('#lista-nomes-documentos');
    lista.replaceChildren();

    documentosLote.forEach((documento, indice) => {
        const linha = document.createElement('div');
        linha.className = 'document-upload-row';

        const arquivo = document.createElement('span');
        arquivo.className = 'document-upload-file';
        arquivo.textContent = documento.arquivo.name;

        const grupo = document.createElement('div');
        grupo.className = 'form-group';

        const id = `nome-documento-lote-${indice}`;
        const rotulo = document.createElement('label');
        rotulo.htmlFor = id;
        rotulo.textContent = 'Nome do documento';

        const campo = document.createElement('input');
        campo.type = 'text';
        campo.id = id;
        campo.className = 'document-upload-name';
        campo.maxLength = 120;
        campo.required = true;
        campo.value = documento.nome;
        campo.addEventListener('input', () => { documento.nome = campo.value; });

        grupo.append(rotulo, campo);
        linha.append(arquivo, grupo);
        lista.append(linha);
    });
}


/* ------------------------------------------------------------------ início */
function iniciar() {
    const token = localStorage.getItem('jwt_token');
    if (!token || tokenExpirado(token)) { encerrarSessao(); return; }

    const nome = localStorage.getItem('nome') || 'Administrador';
    $('#name-of-user').textContent = nome;
    $('#role-of-user').textContent = (localStorage.getItem('cargo') || 'Gestão').toLowerCase();
    $('#avatar-user').textContent = nome.trim().charAt(0).toUpperCase() || 'A';
    $('#saudacao-nome').textContent = nome.trim().split(/\s+/)[0] || 'equipe';

    // Imagem que falhar ao carregar (link antigo/quebrado) vira o placeholder, em vez de ícone quebrado
    document.addEventListener('error', (e) => {
        const img = e.target;
        if (img && img.tagName === 'IMG' && !img.dataset.fallback) { img.dataset.fallback = '1'; img.src = PLACEHOLDER; }
    }, true);

    iniciarDialogos();
    iniciarLightbox();
    iniciarNavegacao();
    iniciarAnimais();
    iniciarDiario();
    iniciarSolicitacoes();
    iniciarFinanceiro();
    iniciarEstrelinhas();
    iniciarParceiros();
    iniciarDocumentos();
    icones();

    const inicial = location.hash.slice(1);
    mostrarSecao(TITULOS[inicial] ? inicial : 'dashboard');
}

iniciar();
