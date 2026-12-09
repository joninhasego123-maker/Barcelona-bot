// Bot Discord (Components V2) — /amistoso
// Requer: npm i discord.js   (versão 14.19 ou mais nova)
// O token é lido de process.env (a hospedagem já injeta). Sem .env.

const fs = require('fs');
const {
  Client,
  Events,
  GatewayIntentBits,
  SlashCommandBuilder,
  MessageFlags,
  ContainerBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} = require('discord.js');

const TOKEN =
  process.env.TOKEN || process.env.DISCORD_TOKEN || process.env.BOT_TOKEN;

const MAX_LINHA = 6; // jogadores de linha
const MAX_GK = 1; // goleiros
const VALIDADE_MS = 24 * 60 * 60 * 1000; // listas antigas somem após 24h
const ARQUIVO = './listas.json';

// Fuso usado para interpretar "21h" (Brasília = -3). Mude aqui se precisar.
const FUSO_HORAS = -3;

const POSICOES = {
  st: 'Atacante',
  cm: 'Meio campo',
  cdm: 'Volante',
  cb: 'Zagueiro',
  gk: 'Goleiro',
};

const EMOJIS = {
  st: '🎯',
  cm: '🧠',
  cdm: '🛡️',
  cb: '🧱',
  gk: '🧤',
};

const DESCRICOES = {
  st: 'Fica na frente e faz os gols',
  cm: 'Organiza o jogo no meio',
  cdm: 'Protege a defesa e rouba a bola',
  cb: 'Fecha a defesa',
  gk: 'Defende o gol',
};

// ---------- Horário ----------
// Aceita: 21, 21h, 21hs, 21h30, 21:30
// Retorna o momento (em ms) da PRÓXIMA vez que der esse horário, ou null se inválido.
function lerHorario(texto) {
  const m = texto
    .trim()
    .toLowerCase()
    .match(/^(\d{1,2})\s*(?:(?:h|hs|hrs|:)\s*(\d{2})?)?$/);
  if (!m) return null;

  const hora = Number(m[1]);
  const minuto = m[2] ? Number(m[2]) : 0;
  if (hora > 23 || minuto > 59) return null;

  const agora = Date.now();
  const deslocado = new Date(agora + FUSO_HORAS * 3600000);
  let alvo =
    Date.UTC(
      deslocado.getUTCFullYear(),
      deslocado.getUTCMonth(),
      deslocado.getUTCDate(),
      hora,
      minuto
    ) -
    FUSO_HORAS * 3600000;

  if (alvo <= agora) alvo += 24 * 3600000; // já passou hoje: vale amanhã
  return alvo;
}

// ---------- Estado (salvo em arquivo para sobreviver a reinícios) ----------
// messageId -> { donoId, canalId, expiraEm, status, criadaEm, jogadores: Map(userId -> pos) }
const listas = new Map();
const timers = new Map(); // messageId -> timeout

function carregar() {
  try {
    const dados = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
    for (const [id, l] of Object.entries(dados)) {
      listas.set(id, { ...l, jogadores: new Map(l.jogadores) });
    }
  } catch {
    // sem arquivo ainda, tudo bem
  }
  limpar();
}

function limpar() {
  const limite = Date.now() - VALIDADE_MS;
  for (const [id, l] of listas) {
    if (l.criadaEm < limite) {
      clearTimeout(timers.get(id));
      timers.delete(id);
      listas.delete(id);
    }
  }
}

function salvar() {
  try {
    limpar();
    const obj = {};
    for (const [id, l] of listas) {
      obj[id] = { ...l, jogadores: [...l.jogadores] };
    }
    fs.writeFileSync(ARQUIVO, JSON.stringify(obj));
  } catch (err) {
    console.error('Não consegui salvar as listas:', err.message);
  }
}

function contar(jogadores) {
  let gk = 0;
  let linha = 0;
  for (const pos of jogadores.values()) {
    if (pos === 'gk') gk++;
    else linha++;
  }
  return { gk, linha };
}

function estaCompleta(jogadores) {
  const { gk, linha } = contar(jogadores);
  return gk >= MAX_GK && linha >= MAX_LINHA;
}

// ---------- Mensagem ----------
function sep() {
  return (s) => s.setDivider(true).setSpacing(SeparatorSpacingSize.Small);
}

function montarMensagem(lista) {
  const { jogadores, expiraEm, status } = lista;
  const fechada = status === 'fechada';
  const completa = estaCompleta(jogadores);

  let cabecalho = fechada ? '## Lista fechada' : '## LF TO 6 + 1 GK @everyone';
  if (expiraEm) {
    const ts = Math.floor(expiraEm / 1000);
    cabecalho += fechada
      ? `\n-# Fechou às <t:${ts}:t>`
      : `\n-# Fecha às <t:${ts}:t> • <t:${ts}:R>`;
  }

  const linhas =
    [...jogadores].map(([id, pos]) => `<@${id}> (${pos})`).join('\n') ||
    '*Ninguém na lista ainda*';

  const container = new ContainerBuilder()
    .setAccentColor(fechada ? 0xed4245 : completa ? 0xfee75c : 0x57f287)
    .addTextDisplayComponents((t) => t.setContent(cabecalho))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents((t) =>
      t.setContent(`### Jogadores (${jogadores.size})\n${linhas}`)
    );

  if (!fechada) {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('amistoso_posicao')
      .setPlaceholder('Escolha sua posição')
      .addOptions(
        ...Object.entries(POSICOES).map(([valor, nome]) =>
          new StringSelectMenuOptionBuilder()
            .setLabel(`${nome} (${valor})`)
            .setDescription(DESCRICOES[valor])
            .setEmoji(EMOJIS[valor])
            .setValue(valor)
        ),
        new StringSelectMenuOptionBuilder()
          .setLabel('Sair da lista')
          .setDescription('Remove você da lista')
          .setEmoji('🚪')
          .setValue('sair')
      );

    container
      .addSeparatorComponents(sep())
      .addActionRowComponents(new ActionRowBuilder().addComponents(menu));
  }

  container
    .addSeparatorComponents(sep())
    .addTextDisplayComponents((t) => t.setContent('-# FRIENDLY BOT • QAV1RO'));

  return container;
}

function opcoesDeEdicao(lista) {
  return {
    components: [montarMensagem(lista)],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  };
}

function aviso(interaction, texto) {
  return interaction.reply({ content: texto, flags: MessageFlags.Ephemeral });
}

// ---------- Fechamento automático ----------
async function fecharLista(messageId) {
  const lista = listas.get(messageId);
  if (!lista || lista.status === 'fechada') return;

  lista.status = 'fechada';
  salvar();

  try {
    const canal = await client.channels.fetch(lista.canalId);
    await canal.messages.edit(messageId, opcoesDeEdicao(lista));
  } catch (err) {
    console.error('Não consegui fechar a lista:', err.message);
  }
}

function agendar(messageId) {
  const lista = listas.get(messageId);
  if (!lista || !lista.expiraEm || lista.status === 'fechada') return;

  clearTimeout(timers.get(messageId));
  const espera = Math.max(lista.expiraEm - Date.now(), 0);

  timers.set(
    messageId,
    setTimeout(() => {
      timers.delete(messageId);
      fecharLista(messageId);
    }, espera)
  );
}

// ---------- Roblox ----------
async function pegarJSON(url, opcoes = {}) {
  const res = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
  return res.json();
}

// Retorna null se o usuário não existir
async function buscarPerfilRoblox(nome) {
  const busca = await pegarJSON('https://users.roblox.com/v1/usernames/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernames: [nome], excludeBannedUsers: false }),
  });

  const achado = busca.data && busca.data[0];
  if (!achado) return null;

  const id = achado.id;
  const opcional = (promessa) => promessa.catch(() => null);

  const [info, amigos, seguidores, seguindo, foto] = await Promise.all([
    pegarJSON(`https://users.roblox.com/v1/users/${id}`),
    opcional(pegarJSON(`https://friends.roblox.com/v1/users/${id}/friends/count`)),
    opcional(pegarJSON(`https://friends.roblox.com/v1/users/${id}/followers/count`)),
    opcional(pegarJSON(`https://friends.roblox.com/v1/users/${id}/followings/count`)),
    opcional(
      pegarJSON(
        `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=420x420&format=Png&isCircular=false`
      )
    ),
  ]);

  return {
    id,
    nome: info.name,
    apelido: info.displayName,
    descricao: info.description || '',
    criadoEm: new Date(info.created).getTime(),
    banido: Boolean(info.isBanned),
    verificado: Boolean(info.hasVerifiedBadge),
    amigos: amigos ? amigos.count : null,
    seguidores: seguidores ? seguidores.count : null,
    seguindo: seguindo ? seguindo.count : null,
    foto: foto && foto.data && foto.data[0] ? foto.data[0].imageUrl || null : null,
  };
}

function montarPerfil(p) {
  const num = (n) => (n == null ? '—' : n.toLocaleString('pt-BR'));
  const ts = Math.floor(p.criadoEm / 1000);
  const url = `https://www.roblox.com/users/${p.id}/profile`;

  const titulo =
    `## ${p.apelido}${p.verificado ? ' ✔️' : ''}\n` +
    `-# @${p.nome} • ID ${p.id}${p.banido ? ' • conta banida' : ''}`;

  let desc = p.descricao.trim();
  if (desc.length > 300) desc = `${desc.slice(0, 297)}...`;
  const descricao = desc ? `> ${desc.replace(/\n+/g, '\n> ')}` : '*Sem descrição*';

  const stats =
    `**Amigos:** ${num(p.amigos)}\n` +
    `**Seguidores:** ${num(p.seguidores)}\n` +
    `**Seguindo:** ${num(p.seguindo)}\n` +
    `**Conta criada:** <t:${ts}:D> (<t:${ts}:R>)`;

  const container = new ContainerBuilder().setAccentColor(0x00a2ff);

  if (p.foto) {
    container.addSectionComponents((s) =>
      s
        .addTextDisplayComponents((t) => t.setContent(titulo))
        .setThumbnailAccessory((th) => th.setURL(p.foto))
    );
  } else {
    container.addTextDisplayComponents((t) => t.setContent(titulo));
  }

  const botao = new ButtonBuilder()
    .setLabel('Abrir perfil')
    .setStyle(ButtonStyle.Link)
    .setURL(url);

  container
    .addSeparatorComponents(sep())
    .addTextDisplayComponents((t) => t.setContent(descricao))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents((t) => t.setContent(stats))
    .addActionRowComponents(new ActionRowBuilder().addComponents(botao))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents((t) => t.setContent('-# FRIENDLY BOT • QAV1RO'));

  return container;
}

// ---------- Bot ----------
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async () => {
  console.log(`Online como ${client.user.tag}`);
  carregar();

  // Retoma o fechamento automático das listas que ficaram abertas
  for (const id of listas.keys()) agendar(id);

  const comando = new SlashCommandBuilder()
    .setName('amistoso')
    .setDescription('Abre uma lista para marcar um amistoso')
    .addStringOption((o) =>
      o
        .setName('horario')
        .setDescription('Hora em que a lista fecha sozinha (ex: 21h ou 21h30)')
        .setMaxLength(10)
    )
    .addStringOption((o) =>
      o
        .setName('posicao')
        .setDescription('Sua posição (já entra na lista)')
        .addChoices(
          ...Object.entries(POSICOES).map(([valor, nome]) => ({
            name: `${nome} (${valor})`,
            value: valor,
          }))
        )
    );

  const comandoRoblox = new SlashCommandBuilder()
    .setName('roblox')
    .setDescription('Mostra o perfil de um jogador do Roblox')
    .addStringOption((o) =>
      o
        .setName('usuario')
        .setDescription('Nome de usuário do Roblox')
        .setRequired(true)
        .setMinLength(3)
        .setMaxLength(21)
    );

  try {
    await client.application.commands.set([
      comando.toJSON(),
      comandoRoblox.toJSON(),
    ]);
    console.log('Comandos /amistoso e /roblox registrados.');
  } catch (err) {
    console.error('Erro ao registrar o comando:', err);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    // /amistoso
    if (interaction.isChatInputCommand() && interaction.commandName === 'amistoso') {
      const horarioTexto = interaction.options.getString('horario');
      let expiraEm = null;

      if (horarioTexto) {
        expiraEm = lerHorario(horarioTexto);
        if (!expiraEm) {
          return aviso(
            interaction,
            'Não entendi o horário. Use algo como 21h, 21h30 ou 21:30.'
          );
        }
      }

      const lista = {
        donoId: interaction.user.id,
        canalId: interaction.channelId,
        expiraEm,
        status: 'aberta',
        criadaEm: Date.now(),
        jogadores: new Map(),
      };

      const posicao = interaction.options.getString('posicao');
      if (posicao) lista.jogadores.set(interaction.user.id, posicao);

      await interaction.reply({
        components: [montarMensagem(lista)],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: ['everyone'] },
      });

      const msg = await interaction.fetchReply();
      listas.set(msg.id, lista);
      salvar();
      agendar(msg.id);
      return;
    }

    // /roblox
    if (interaction.isChatInputCommand() && interaction.commandName === 'roblox') {
      const nome = interaction.options.getString('usuario', true).trim().replace(/^@/, '');

      if (!/^[A-Za-z0-9_]{3,20}$/.test(nome)) {
        return aviso(
          interaction,
          'Nome de usuário inválido. Use de 3 a 20 letras, números ou _.'
        );
      }

      await interaction.deferReply(); // as consultas ao Roblox podem passar de 3 segundos

      let perfil;
      try {
        perfil = await buscarPerfilRoblox(nome);
      } catch (err) {
        console.error('Erro ao consultar o Roblox:', err.message);
        return interaction.editReply({
          content: 'Não consegui falar com o Roblox agora. Tente de novo daqui a pouco.',
        });
      }

      if (!perfil) {
        return interaction.editReply({
          content: `Não achei nenhum usuário chamado **${nome}**.`,
        });
      }

      await interaction.editReply({
        components: [montarPerfil(perfil)],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
      return;
    }

    // Menu de posição
    if (interaction.isStringSelectMenu() && interaction.customId === 'amistoso_posicao') {
      const lista = listas.get(interaction.message.id);
      if (!lista) {
        return aviso(interaction, 'Essa lista expirou. Use /amistoso para criar outra.');
      }
      if (lista.status === 'fechada' || (lista.expiraEm && Date.now() >= lista.expiraEm)) {
        return aviso(interaction, 'Essa lista já foi fechada.');
      }

      const { jogadores } = lista;
      const escolha = interaction.values[0];
      const userId = interaction.user.id;
      const estavaCompleta = estaCompleta(jogadores);

      if (escolha === 'sair') {
        jogadores.delete(userId);
      } else {
        // conta vagas sem contar a própria pessoa (ela pode estar trocando de posição)
        const outros = new Map([...jogadores].filter(([id]) => id !== userId));
        const { gk, linha } = contar(outros);

        if (escolha === 'gk' && gk >= MAX_GK) {
          return aviso(interaction, 'A vaga de goleiro já foi preenchida.');
        }
        if (escolha !== 'gk' && linha >= MAX_LINHA) {
          return aviso(interaction, 'As 6 vagas de linha já foram preenchidas.');
        }

        jogadores.set(userId, escolha); // mantém a ordem se já estava na lista
      }

      salvar();
      await interaction.update(opcoesDeEdicao(lista));

      // Avisa todo mundo quando a lista acabou de completar
      if (!estavaCompleta && estaCompleta(jogadores)) {
        const mencoes = [...jogadores.keys()].map((id) => `<@${id}>`).join(' ');
        await interaction.followUp({
          content: `Lista completa! ${mencoes}`,
          allowedMentions: { users: [...jogadores.keys()] },
        });
      }
    }
  } catch (err) {
    console.error('Erro na interação:', err);
    try {
      const resposta = {
        content: 'Deu erro aqui. Tente de novo.',
        flags: MessageFlags.Ephemeral,
      };
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(resposta);
      } else {
        await interaction.reply(resposta);
      }
    } catch {
      // interação já expirou
    }
  }
});

// Evita que o bot caia por erros soltos
process.on('unhandledRejection', (err) => console.error('unhandledRejection:', err));
process.on('uncaughtException', (err) => console.error('uncaughtException:', err));

client.login(TOKEN);
