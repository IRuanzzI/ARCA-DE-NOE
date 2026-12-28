'use strict';

/* =========================================================================
   ARCA DE NOÉ — site público
   Seções dinâmicas: animais (adoção/apadrinhamento), dia-a-dia, estrelinhas.
   ========================================================================= */

const API_URL = 'https://arca-de-noe.rga.tec.br';
const PLACEHOLDER = 'assets/imgs/placeholder.svg';

// Seção "Transparência": preencha para exibir (a seção fica oculta enquanto a lista estiver vazia).
// Exemplo: { titulo: 'Diretoria 2025–2026', detalhe: 'Presidente: Fulana de Tal' }
const TRANSPARENCIA = [];

const $ = (seletor, raiz = document) => raiz.querySelector(seletor);
const $$ = (seletor, raiz = document) => Array.from(raiz.querySelectorAll(seletor));
const reduzirMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ utilidades */
function esc(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Só aceita imagens em data URL, https ou arquivos do próprio site (evita injeção por atributo src)
function imgSegura(src) {
    if (typeof src !== 'string') return PLACEHOLDER;
    const s = src.trim();
    // "default-placeholder": endereço de um arquivo que não existe, que chegou a ser gravado como foto de alguns animais
    if (!s || s === 'null' || s === 'undefined' || s.includes('default-placeholder')) return PLACEHOLDER;
    return /^(data:image\/(png|jpe?g|webp|gif);base64,|https:\/\/|\/?assets\/)/i.test(s) ? s : PLACEHOLDER;
}

function nomeBonito(nome) {
    return String(nome ?? '').trim().toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
}

function dataBR(texto) {
    if (!texto) return '';
    const m = String(texto).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(texto);
}

function icones() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
}

async function buscarJson(caminho, limiteMs = 20000) {
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), limiteMs);
    try {
        const resposta = await fetch(`${API_URL}${caminho}`, { signal: controle.signal });
        if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        return await resposta.json();
    } finally {
        clearTimeout(timer);
    }
}

function estadoVazio(titulo, texto) {
    return `<div class="state-box"><strong>${esc(titulo)}</strong>${esc(texto)}</div>`;
}

function estadoErro(container, aoTentar) {
    container.innerHTML = `
        <div class="state-box">
            <strong>Não conseguimos carregar agora</strong>
            Verifique sua conexão e tente novamente.<br>
            <button type="button" class="btn btn-ghost" data-tentar>Tentar de novo</button>
        </div>`;
    $('[data-tentar]', container).addEventListener('click', () => {
        container.innerHTML = '<div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div>';
        aoTentar();
    });
}

/* ------------------------------------------------------------------ diálogos */
function abrirDialogo(dialogo) {
    if (!dialogo.open) dialogo.showModal();
    document.body.classList.add('no-scroll');
}

function iniciarDialogos() {
    $$('dialog.dlg').forEach((dialogo) => {
        dialogo.addEventListener('close', () => {
            if (!$$('dialog.dlg[open]').length) document.body.classList.remove('no-scroll');
        });
        // Clique fora do cartão (no fundo escurecido) fecha
        dialogo.addEventListener('click', (e) => { if (e.target === dialogo) dialogo.close(); });
        $$('[data-close]', dialogo).forEach((b) => b.addEventListener('click', () => dialogo.close()));
    });
}

/* ------------------------------------------------------------------ visualizador de fotos */
const lightbox = { itens: [], indice: 0, titulo: '' };

function abrirLightbox(itens, indice = 0, titulo = '') {
    const validos = itens.filter((i) => i && i.src);
    if (!validos.length) return;
    lightbox.itens = validos;
    lightbox.indice = Math.min(Math.max(indice, 0), validos.length - 1);
    lightbox.titulo = titulo;
    mostrarFotoLightbox();
    abrirDialogo($('#dlg-lightbox'));
}

function mostrarFotoLightbox() {
    const { itens, indice, titulo } = lightbox;
    const item = itens[indice];
    const img = $('#lb-img');
    img.src = item.src;
    img.alt = item.alt || titulo || 'Foto da Arca de Noé';
    $('#lb-titulo').textContent = item.titulo || titulo || '';
    $('#lb-legenda').textContent = item.legenda || '';
    $('#lb-contador').textContent = itens.length > 1 ? `${indice + 1} / ${itens.length}` : '';
    $('#lb-prev').hidden = itens.length < 2;
    $('#lb-next').hidden = itens.length < 2;
}

function moverLightbox(passo) {
    const total = lightbox.itens.length;
    if (total < 2) return;
    lightbox.indice = (lightbox.indice + passo + total) % total;
    mostrarFotoLightbox();
}

function iniciarLightbox() {
    const dialogo = $('#dlg-lightbox');
    $('#lb-fechar').addEventListener('click', () => dialogo.close());
    $('#lb-prev').addEventListener('click', () => moverLightbox(-1));
    $('#lb-next').addEventListener('click', () => moverLightbox(1));
    dialogo.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft') moverLightbox(-1);
        if (e.key === 'ArrowRight') moverLightbox(1);
    });
    dialogo.addEventListener('close', () => { $('#lb-img').removeAttribute('src'); });

    // Gesto de arrastar no celular
    let inicioX = null;
    dialogo.addEventListener('touchstart', (e) => { inicioX = e.changedTouches[0].clientX; }, { passive: true });
    dialogo.addEventListener('touchend', (e) => {
        if (inicioX === null) return;
        const dx = e.changedTouches[0].clientX - inicioX;
        inicioX = null;
        if (Math.abs(dx) > 55) moverLightbox(dx < 0 ? 1 : -1);
    }, { passive: true });

    // Galeria estática de resgates
    const galeria = $('#galeria-resgates');
    if (galeria) {
        const botoes = $$('.photo-btn', galeria);
        const itens = botoes.map((b) => ({ src: b.dataset.full, alt: $('img', b).alt, legenda: b.dataset.legenda || '' }));
        botoes.forEach((botao, i) => botao.addEventListener('click', () => abrirLightbox(itens, i, 'Resgates da Arca de Noé')));
    }
}

/* ------------------------------------------------------------------ trilhos (carrosséis) */
function iniciarTrilho(trilho) {
    const faixa = $('.rail-track', trilho);
    const anterior = $('.rail-prev', trilho);
    const proximo = $('.rail-next', trilho);
    if (!faixa) return;

    let agendado = false;
    const atualizar = () => {
        agendado = false;
        const max = faixa.scrollWidth - faixa.clientWidth;
        trilho.classList.toggle('no-overflow', max <= 4);
        if (anterior) anterior.disabled = faixa.scrollLeft <= 4;
        if (proximo) proximo.disabled = faixa.scrollLeft >= max - 4;
    };
    const agendar = () => { if (!agendado) { agendado = true; requestAnimationFrame(atualizar); } };

    const passo = () => Math.max(faixa.clientWidth * 0.85, 240);
    if (anterior) anterior.addEventListener('click', () => faixa.scrollBy({ left: -passo(), behavior: 'smooth' }));
    if (proximo) proximo.addEventListener('click', () => faixa.scrollBy({ left: passo(), behavior: 'smooth' }));

    // Setas do teclado quando a faixa está em foco
    faixa.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); faixa.scrollBy({ left: passo(), behavior: 'smooth' }); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); faixa.scrollBy({ left: -passo(), behavior: 'smooth' }); }
    });

    faixa.addEventListener('scroll', agendar, { passive: true });
    window.addEventListener('resize', agendar);
    if ('ResizeObserver' in window) new ResizeObserver(agendar).observe(faixa);
    new MutationObserver(agendar).observe(faixa, { childList: true, subtree: true });
    faixa.addEventListener('load', agendar, true); // imagens que terminam de carregar mudam a largura
    agendar();
}

/* ------------------------------------------------------------------ cabeçalho, menu e seção ativa */
function iniciarCabecalho() {
    const cabecalho = $('.site-header');
    const menu = $('#menu');
    const burger = $('#btn-menu');

    const aoRolar = () => cabecalho.classList.toggle('is-scrolled', window.scrollY > 12);
    aoRolar();
    window.addEventListener('scroll', aoRolar, { passive: true });

    const fecharMenu = () => {
        menu.classList.remove('is-open');
        burger.setAttribute('aria-expanded', 'false');
        burger.setAttribute('aria-label', 'Abrir menu');
    };
    burger.addEventListener('click', () => {
        const abrir = !menu.classList.contains('is-open');
        menu.classList.toggle('is-open', abrir);
        burger.setAttribute('aria-expanded', String(abrir));
        burger.setAttribute('aria-label', abrir ? 'Fechar menu' : 'Abrir menu');
    });
    $$('a', menu).forEach((a) => a.addEventListener('click', fecharMenu));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharMenu(); });
    document.addEventListener('click', (e) => {
        if (menu.classList.contains('is-open') && !menu.contains(e.target) && !burger.contains(e.target)) fecharMenu();
    });

    // Destaca no menu a seção que está na tela
    const links = $$('a[href^="#"]', menu).filter((a) => a.id !== 'btn-login-nav');
    const secoes = links.map((a) => document.getElementById(a.getAttribute('href').slice(1))).filter(Boolean);
    if ('IntersectionObserver' in window && secoes.length) {
        const observador = new IntersectionObserver((entradas) => {
            entradas.forEach((entrada) => {
                if (!entrada.isIntersecting) return;
                links.forEach((a) => {
                    if (a.getAttribute('href') === `#${entrada.target.id}`) a.setAttribute('aria-current', 'true');
                    else a.removeAttribute('aria-current');
                });
            });
        }, { rootMargin: '-45% 0px -50% 0px' });
        secoes.forEach((s) => observador.observe(s));
    }
}

function iniciarRevelar() {
    const itens = $$('[data-reveal]');
    if (reduzirMovimento || !('IntersectionObserver' in window)) {
        itens.forEach((i) => i.classList.add('is-visible'));
        return;
    }
    const observador = new IntersectionObserver((entradas) => {
        entradas.forEach((entrada) => {
            if (entrada.isIntersecting) {
                entrada.target.classList.add('is-visible');
                observador.unobserve(entrada.target);
            }
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    itens.forEach((i) => observador.observe(i));
}

/* ------------------------------------------------------------------ texto "digitado" da introdução */
function iniciarDigitacao() {
    const paragrafo = $('#texto-animado');
    if (!paragrafo) return;
    const fonte = $('.typed-sr', paragrafo);
    const fantasma = $('.typed-ghost', paragrafo);
    const agora = $('.typed-now', paragrafo);
    if (!fonte || !fantasma || !agora) return;

    const texto = fonte.textContent.replace(/\s+/g, ' ').trim();
    fantasma.textContent = texto;           // reserva o espaço final: o texto não "empurra" a página enquanto digita
    const concluir = () => { agora.textContent = texto; paragrafo.classList.add('is-done'); };

    if (reduzirMovimento) { concluir(); return; }

    const MS_POR_LETRA = 20;
    let inicio = null;
    let ativo = true;
    const passo = (t) => {
        if (!ativo) return;
        if (inicio === null) inicio = t;
        const letras = Math.min(texto.length, Math.floor((t - inicio) / MS_POR_LETRA));
        agora.textContent = texto.slice(0, letras);
        if (letras < texto.length) requestAnimationFrame(passo);
        else paragrafo.classList.add('is-done');
    };
    // Clique no texto mostra tudo de uma vez
    paragrafo.addEventListener('click', () => { ativo = false; concluir(); });

    const comecar = () => requestAnimationFrame(passo);
    if ('IntersectionObserver' in window) {
        const observador = new IntersectionObserver((entradas) => {
            if (entradas.some((e) => e.isIntersecting)) { observador.disconnect(); comecar(); }
        });
        observador.observe(paragrafo);
    } else {
        comecar();
    }
}

/* ------------------------------------------------------------------ Pix */
async function copiarChavePix() {
    const chave = $('#chave-pix');
    const status = $('#pix-copy-status');
    if (!chave || !status) return;
    const texto = chave.textContent.trim();
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(texto);
        } else {
            const campo = document.createElement('textarea');
            campo.value = texto;
            campo.setAttribute('readonly', '');
            campo.style.cssText = 'position:fixed;opacity:0';
            document.body.appendChild(campo);
            try {
                campo.select();
                if (!document.execCommand('copy')) throw new Error('copy');
            } finally {
                campo.remove();
            }
        }
        status.textContent = 'Chave Pix copiada!';
        setTimeout(() => { status.textContent = ''; }, 3500);
    } catch (erro) {
        console.error('Erro ao copiar a chave Pix:', erro);
        status.style.color = '#ff9aa6';
        status.textContent = 'Não foi possível copiar. Selecione a chave manualmente.';
    }
}

/* ------------------------------------------------------------------ animais (adoção / apadrinhamento) */
const estado = { animais: [] };

function cartaoAnimal(animal, modo) {
    const pront = animal.prontuario || {};
    const nome = nomeBonito(animal.nome) || 'Sem nome';
    const vacinas = Array.isArray(pront.vacinas) && pront.vacinas.length ? pront.vacinas.join(', ') : '';
    const linhas = [
        pront.dataEntrada ? `<li><i data-lucide="calendar"></i><span>No abrigo desde ${esc(dataBR(pront.dataEntrada))}</span></li>` : '',
        pront.idade ? `<li><i data-lucide="cake-slice"></i><span>${esc(pront.idade)}</span></li>` : '',
        vacinas ? `<li><i data-lucide="syringe"></i><span>${esc(vacinas)}</span></li>` : ''
    ].join('');
    const adotar = modo === 'adocao';
    return `
        <article class="card card--animal">
            <button type="button" class="card-photo" data-act="ampliar" data-id="${esc(animal.id)}" aria-label="Ampliar foto de ${esc(nome)}">
                <img src="${esc(imgSegura(animal.foto))}" alt="${esc(nome)}, animal disponível para ${adotar ? 'adoção' : 'apadrinhamento'}" loading="lazy" decoding="async">
            </button>
            <div class="card-body">
                <h3>${esc(nome)}</h3>
                ${linhas ? `<ul class="card-meta">${linhas}</ul>` : ''}
                <button type="button" class="btn ${adotar ? 'btn-primary' : 'btn-amber'}" data-act="${adotar ? 'adotar' : 'apadrinhar'}" data-id="${esc(animal.id)}">
                    <i data-lucide="${adotar ? 'heart' : 'hand-heart'}"></i> ${adotar ? 'Adotar' : 'Apadrinhar'} ${esc(nome)}
                </button>
            </div>
        </article>`;
}

function renderizarAnimais() {
    const listaAdocao = $('#lista-adocao');
    const listaApadrinhe = $('#lista-apadrinhe');
    const animais = estado.animais;
    if (!animais.length) {
        const vazio = estadoVazio('Nenhum animal disponível no momento', 'Volte em breve: novos amigos chegam sempre. Enquanto isso, você pode ajudar com uma doação.');
        listaAdocao.innerHTML = vazio;
        listaApadrinhe.innerHTML = vazio;
    } else {
        listaAdocao.innerHTML = animais.map((a) => cartaoAnimal(a, 'adocao')).join('');
        listaApadrinhe.innerHTML = animais.map((a) => cartaoAnimal(a, 'apadrinhe')).join('');
    }
    icones();
}

async function carregarAnimais() {
    try {
        const lista = await buscarJson('/animal');
        estado.animais = (Array.isArray(lista) ? lista : []).filter((a) => a && a.disponivel !== false);
        renderizarAnimais();
    } catch (erro) {
        console.error('Erro ao carregar animais:', erro);
        estadoErro($('#lista-adocao'), carregarAnimais);
        estadoErro($('#lista-apadrinhe'), carregarAnimais);
    }
}

function iniciarCliqueAnimais() {
    ['#lista-adocao', '#lista-apadrinhe'].forEach((seletor) => {
        $(seletor).addEventListener('click', (e) => {
            const alvo = e.target.closest('[data-act]');
            if (!alvo) return;
            const animal = estado.animais.find((a) => String(a.id) === alvo.dataset.id);
            if (!animal) return;
            const acao = alvo.dataset.act;
            if (acao === 'ampliar') {
                abrirLightbox([{ src: imgSegura(animal.foto), alt: nomeBonito(animal.nome) }], 0, nomeBonito(animal.nome));
            } else {
                abrirSolicitacao(acao === 'adotar' ? 'Adoção' : 'Apadrinhamento', animal.id);
            }
        });
    });
}

/* ------------------------------------------------------------------ solicitações */
let tipoSolicitacao = 'Adoção';

function abrirSolicitacao(tipo, animalId) {
    tipoSolicitacao = tipo;
    const dialogo = $('#dlg-solicitacao');
    const adocao = tipo === 'Adoção';
    $('#sol-titulo').textContent = adocao ? 'Formulário de Adoção' : 'Formulário de Apadrinhamento';
    $('#sol-lead').textContent = 'Preencha os dados abaixo e entraremos em contato.';
    $('#sol-sucesso-texto').textContent = adocao
        ? 'Recebemos seu interesse em adotar. Entraremos em contato em breve para conversar com você.'
        : 'Recebemos seu pedido de apadrinhamento. Entraremos em contato em breve para explicar como ajudar.';

    const seletor = $('#sol-animal');
    seletor.innerHTML = '<option value="">Selecione...</option>' +
        estado.animais.map((a) => `<option value="${esc(a.id)}">${esc(nomeBonito(a.nome))}</option>`).join('');
    seletor.value = animalId != null ? String(animalId) : '';

    $('#form-solicitacao').hidden = false;
    $('#sol-sucesso').hidden = true;
    $('#sol-msg').textContent = '';
    abrirDialogo(dialogo);
    icones();
    setTimeout(() => $('#sol-nome').focus(), 60);
}

function mascararTelefone(campo) {
    const d = campo.value.replace(/\D/g, '').slice(0, 11);
    let r = d;
    if (d.length > 10) r = `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    else if (d.length > 6) r = `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    else if (d.length > 2) r = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    else if (d.length) r = `(${d}`;
    campo.value = r;
}

async function enviarSolicitacao(evento) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const botao = $('#sol-enviar');
    const msg = $('#sol-msg');
    if (botao.disabled) return;
    msg.textContent = '';

    const nome = $('#sol-nome').value.trim();
    const email = $('#sol-email').value.trim();
    const telefone = $('#sol-telefone').value.trim();
    const endereco = $('#sol-endereco').value.trim();
    const animalId = $('#sol-animal').value;

    if (!animalId) { msg.textContent = 'Selecione o animal desejado na lista.'; return; }
    if (nome.length < 3) { msg.textContent = 'Informe seu nome completo.'; return; }
    if (telefone.replace(/\D/g, '').length < 10) { msg.textContent = 'Informe um WhatsApp válido, com DDD.'; return; }

    botao.disabled = true;
    const rotuloOriginal = botao.innerHTML;
    botao.textContent = 'Enviando...';

    try {
        const resposta = await fetch(`${API_URL}/animal/solicitacao/${encodeURIComponent(animalId)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nome, email, telefone, endereco: endereco || null, tipo: tipoSolicitacao })
        });
        if (resposta.ok) {
            form.reset();
            form.hidden = true;
            $('#sol-sucesso').hidden = false;
            icones();
        } else if (resposta.status === 404) {
            msg.textContent = 'Este animal não está mais disponível. Escolha outro na lista.';
        } else if (resposta.status === 409) {
            msg.textContent = 'Já recebemos um pedido seu com este e-mail para este animal. Em breve entraremos em contato!';
        } else if (resposta.status === 400) {
            msg.textContent = 'Confira os dados informados (nome, e-mail e WhatsApp com DDD) e tente de novo.';
        } else {
            msg.textContent = 'Não foi possível enviar agora. Tente novamente em instantes.';
        }
    } catch (erro) {
        console.error('Erro ao enviar solicitação:', erro);
        msg.textContent = 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
    } finally {
        botao.disabled = false;
        botao.innerHTML = rotuloOriginal;
        icones();
    }
}

function iniciarFormularioSolicitacao() {
    const form = $('#form-solicitacao');
    form.addEventListener('submit', enviarSolicitacao);
    $('#sol-telefone').addEventListener('input', (e) => mascararTelefone(e.target));
    // O cadastro da associação é em maiúsculas (igual ao painel): só o nome é convertido
    $('#sol-nome').addEventListener('input', (e) => {
        const campo = e.target;
        const ini = campo.selectionStart;
        const fim = campo.selectionEnd;
        campo.value = campo.value.toUpperCase();
        campo.setSelectionRange(ini, fim);
    });
}

/* ------------------------------------------------------------------ dia-a-dia */
function fotosDoPost(post) {
    if (Array.isArray(post.foto)) return post.foto.map(imgSegura).filter((f) => f !== PLACEHOLDER);
    if (typeof post.foto === 'string' && post.foto && post.foto !== 'null') return [imgSegura(post.foto)];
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

async function carregarDiaADia() {
    const container = $('#dia-a-dia-dinamico');
    try {
        const lista = await buscarJson('/diario');
        const posts = (Array.isArray(lista) ? lista : []).slice().sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
        if (!posts.length) {
            container.innerHTML = estadoVazio('Nenhuma atualização recente', 'Em breve compartilharemos a rotina do abrigo por aqui.');
            return;
        }
        container.innerHTML = posts.map((post, i) => {
            const fotos = fotosDoPost(post);
            const videos = videosDoPost(post);
            const totalMidias = fotos.length + videos.length;
            const data = dataBR(post.data);
            const fotosHtml = fotos.map((src, indice) => `
                <button type="button" class="card-photo" data-post="${i}" data-photo-index="${indice}"
                    aria-label="Abrir foto ${indice + 1} da publicação${data ? ' de ' + esc(data) : ''}">
                    <img src="${esc(src)}" alt="Foto ${indice + 1} da rotina${data ? ' em ' + esc(data) : ''}" loading="lazy" decoding="async">
                    ${indice === 0 && totalMidias > 1 ? `<span class="card-badge">${totalMidias} mídias</span>` : ''}
                </button>`).join('');
            const videosHtml = videos.map((src, indice) => `
                <video class="post-video" controls playsinline preload="metadata"
                    aria-label="Vídeo ${indice + 1} da rotina${data ? ' em ' + esc(data) : ''}" src="${esc(src)}"></video>`).join('');
            return `
            <article class="card card--post">
                <div class="post-media">
                    ${fotosHtml}${videosHtml}
                    ${totalMidias ? '' : `<div class="post-media-placeholder"><img src="${PLACEHOLDER}" alt="Publicação sem mídia"></div>`}
                </div>
                <div class="card-body">
                    ${data ? `<span class="card-date">${esc(data)}</span>` : ''}
                    <p class="card-text">${esc(post.descricao || 'Rotina de amor no abrigo.')}</p>
                </div>
            </article>`;
        }).join('');
        icones();

        container.onclick = (e) => {
            const botao = e.target.closest('[data-post]');
            if (!botao) return;
            const post = posts[Number(botao.dataset.post)];
            const fotos = fotosDoPost(post);
            if (!fotos.length) return;
            const data = dataBR(post.data);
            abrirLightbox(
                fotos.map((src, n) => ({ src, alt: `Foto ${n + 1} do dia a dia`, legenda: post.descricao || '' })),
                Number(botao.dataset.photoIndex) || 0,
                data ? `Dia-a-dia · ${data}` : 'Dia-a-dia no abrigo'
            );
        };
    } catch (erro) {
        console.error('Erro ao carregar o dia-a-dia:', erro);
        estadoErro(container, carregarDiaADia);
    }
}

/* ------------------------------------------------------------------ estrelinhas */
async function carregarEstrelinhas() {
    const container = $('#estrelinhas-dinamico');
    try {
        const lista = await buscarJson('/animal/estrelinhas');
        const estrelas = Array.isArray(lista) ? lista : [];
        if (!estrelas.length) {
            container.innerHTML = estadoVazio('Nenhuma estrelinha registrada', 'Este espaço guarda a memória dos animais que passaram pela Arca.');
            return;
        }
        container.innerHTML = estrelas.map((estrela, i) => {
            const nome = nomeBonito(estrela.nome) || 'Estrelinha';
            return `
            <article class="card card--star">
                <button type="button" class="card-photo" data-estrela="${i}" aria-label="Ampliar foto de ${esc(nome)}">
                    <img src="${esc(imgSegura(estrela.foto))}" alt="Foto de ${esc(nome)}, em memória" loading="lazy" decoding="async">
                    <span class="card-star" aria-hidden="true"><i data-lucide="star"></i></span>
                </button>
                <div class="card-body">
                    <h3>${esc(nome)}</h3>
                    ${estrela.descricao ? `<p class="card-text">${esc(estrela.descricao)}</p>` : ''}
                </div>
            </article>`;
        }).join('');
        icones();

        container.onclick = (e) => {
            const botao = e.target.closest('[data-estrela]');
            if (!botao) return;
            const estrela = estrelas[Number(botao.dataset.estrela)];
            abrirLightbox([{ src: imgSegura(estrela.foto), alt: nomeBonito(estrela.nome), legenda: estrela.descricao || '' }], 0, nomeBonito(estrela.nome));
        };
    } catch (erro) {
        console.error('Erro ao carregar estrelinhas:', erro);
        estadoErro(container, carregarEstrelinhas);
    }
}

/* ------------------------------------------------------------------ transparência */
function renderizarTransparencia() {
    const secao = $('#transparencia');
    const lista = $('#diretorias-lista');
    if (!secao || !lista || !TRANSPARENCIA.length) return;
    lista.innerHTML = TRANSPARENCIA.map((item) =>
        `<li><strong>${esc(item.titulo)}</strong><span>${esc(item.detalhe || '')}</span></li>`).join('');
    secao.hidden = false;
}

/* ------------------------------------------------------------------ acesso restrito */
function iniciarLogin() {
    const link = $('#btn-login-nav');
    const dialogo = $('#dlg-login');
    const form = $('#form-acesso-admin');

    link.addEventListener('click', (e) => {
        e.preventDefault();
        $('#erro').textContent = '';
        abrirDialogo(dialogo);
        setTimeout(() => $('#admin-user').focus(), 60);
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); entrar(); });
}

async function entrar() {
    const nome = $('#admin-user').value.trim();
    const senha = $('#admin-pass').value.trim();
    const mensagem = $('#erro');
    const botao = $('#btn-entrar');
    mensagem.textContent = '';
    if (!nome || !senha) { mensagem.textContent = 'Informe usuário e senha.'; return; }

    botao.disabled = true;
    botao.textContent = 'Entrando...';
    try {
        const resposta = await fetch(`${API_URL}/usuarios/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nome, senha })
        });
        if (resposta.status === 200) {
            const dados = await resposta.json();
            if (dados.token) localStorage.setItem('jwt_token', dados.token);
            if (dados.nome) localStorage.setItem('nome', dados.nome);
            if (dados.cargo) localStorage.setItem('cargo', dados.cargo);
            if (dados.id) localStorage.setItem('usuario.id', dados.id);
            window.location.href = 'admin.html';
            return;
        }
        mensagem.textContent = resposta.status === 401 || resposta.status === 403
            ? 'Usuário ou senha incorretos!'
            : 'O servidor não respondeu como esperado. Tente novamente.';
    } catch (erro) {
        console.error('Erro na requisição de login:', erro);
        mensagem.textContent = 'Erro ao conectar com o servidor. Tente novamente.';
    }
    botao.disabled = false;
    botao.textContent = 'Entrar';
}

/* ------------------------------------------------------------------ início */
/* ------------------------------------------------------------------ parceiros */
// O contato é texto livre: vira link quando dá para reconhecer o formato
function linkContato(contato) {
    const texto = String(contato ?? '').trim();
    if (!texto) return '';
    const digitos = texto.replace(/\D/g, '');
    let href = '';
    if (/^https?:\/\/\S+$/i.test(texto)) href = texto;
    else if (/^www\.\S+$/i.test(texto)) href = `https://${texto}`;
    else if (/^@[\w.]+$/.test(texto)) href = `https://www.instagram.com/${texto.slice(1)}/`;
    else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto)) href = `mailto:${texto}`;
    else if (/^[\d\s()+.-]+$/.test(texto) && digitos.length >= 8) href = `tel:${texto.startsWith('+') ? '+' : ''}${digitos}`;
    if (!href) return `<span class="parceiro-contato">${esc(texto)}</span>`;
    const externo = href.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a class="parceiro-contato" href="${esc(href)}"${externo}>${esc(texto.replace(/^https?:\/\/(www\.)?|\/$/gi, ''))}</a>`;
}

// A seção (e o link no menu) só aparece quando há parceiros cadastrados
async function carregarParceiros() {
    try {
        const lista = await buscarJson('/parceiros');
        if (!Array.isArray(lista) || !lista.length) return;
        $('#parceiros-dinamico').innerHTML = lista.map((p) => {
            const foto = imgSegura(p.foto);
            return `
            <li class="parceiro">
                ${foto === PLACEHOLDER ? '' : `<img src="${esc(foto)}" alt="" loading="lazy" decoding="async">`}
                <h3>${esc(p.nome)}</h3>
                ${p.infoAdicional ? `<p>${esc(p.infoAdicional)}</p>` : ''}
                ${linkContato(p.contato)}
            </li>`;
        }).join('');
        $('#parceiros').hidden = false;
        $('#link-parceiros').hidden = false;
        icones();
    } catch (erro) {
        console.error(erro);
    }
}

function iniciar() {
    // Qualquer imagem que falhar ao carregar (link antigo/quebrado) vira o placeholder, em vez de ícone quebrado
    document.addEventListener('error', (e) => {
        const img = e.target;
        if (img && img.tagName === 'IMG' && !img.dataset.fallback) { img.dataset.fallback = '1'; img.src = PLACEHOLDER; }
    }, true);

    iniciarCabecalho();
    iniciarDialogos();
    iniciarLightbox();
    iniciarCliqueAnimais();
    iniciarFormularioSolicitacao();
    iniciarLogin();
    iniciarRevelar();
    iniciarDigitacao();
    $$('[data-rail]').forEach(iniciarTrilho);

    const botaoPix = $('#btn-copiar-pix');
    if (botaoPix) botaoPix.addEventListener('click', copiarChavePix);
    const ano = $('#ano');
    if (ano) ano.textContent = new Date().getFullYear();

    renderizarTransparencia();
    icones();

    carregarAnimais();
    carregarDiaADia();
    carregarEstrelinhas();
    carregarParceiros();
}

iniciar();
