// Bot Discord (Components V2) — /amistoso
// Requer: npm i discord.js   (versão 14.19 ou mais nova)
// O token é lido de process.env (a hospedagem já injeta). Sem .env.

const fs = require('fs');
const {
  Client,
  Events,
  GatewayIntentBits,
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  ButtonStyle,
  ContainerBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} = require('discord.js');

const TOKEN =
  process.env.TOKEN || process.env.DISCORD_TOKEN || process.env.BOT_TOKEN;

const MAX_LINHA = 6; // jogadores de linha
const MAX_GK = 1; // goleiros
const VALIDADE_MS = 24 * 60 * 60 * 1000; // listas antigas somem após 24h
const ARQUIVO = './listas.json';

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

// ---------- Estado (salvo em arquivo para sobreviver a reinícios) ----------
// messageId -> { donoId, horario, status, criadaEm, jogadores: Map(userId -> pos) }
const listas = new Map();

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
    if (l.criadaEm < limite) listas.delete(id);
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
  const { jogadores, horario, status } = lista;
  const fechada = status === 'fechada';
  const completa = estaCompleta(jogadores);

  const titulo = fechada
    ? '## Lista fechada'
    : '## LF TO 6 + 1 GK @everyone';
  const cabecalho = horario ? `${titulo}\n-# Horário: ${horario}` : titulo;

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

    const fechar = new ButtonBuilder()
      .setCustomId('amistoso_fechar')
      .setLabel('Fechar lista')
      .setStyle(ButtonStyle.Danger);

    container
      .addSeparatorComponents(sep())
      .addActionRowComponents(new ActionRowBuilder().addComponents(menu))
      .addActionRowComponents(new ActionRowBuilder().addComponents(fechar));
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

// ---------- Bot ----------
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async () => {
  console.log(`Online como ${client.user.tag}`);
  carregar();

  const comando = new SlashCommandBuilder()
    .setName('amistoso')
    .setDescription('Abre uma lista para marcar um amistoso')
    .addStringOption((o) =>
      o
        .setName('horario')
        .setDescription('Horário do amistoso (ex: 21h)')
        .setMaxLength(50)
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

  try {
    await client.application.commands.set([comando.toJSON()]);
    console.log('Comando /amistoso registrado.');
  } catch (err) {
    console.error('Erro ao registrar o comando:', err);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    // /amistoso
    if (interaction.isChatInputCommand() && interaction.commandName === 'amistoso') {
      const lista = {
        donoId: interaction.user.id,
        horario: interaction.options.getString('horario'),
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
      return;
    }

    // Menu de posição
    if (interaction.isStringSelectMenu() && interaction.customId === 'amistoso_posicao') {
      const lista = listas.get(interaction.message.id);
      if (!lista) {
        return aviso(interaction, 'Essa lista expirou. Use /amistoso para criar outra.');
      }
      if (lista.status === 'fechada') {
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
      return;
    }

    // Botão: fechar lista
    if (interaction.isButton() && interaction.customId === 'amistoso_fechar') {
      const lista = listas.get(interaction.message.id);
      if (!lista) {
        return aviso(interaction, 'Essa lista expirou. Use /amistoso para criar outra.');
      }

      const podeFechar =
        interaction.user.id === lista.donoId ||
        interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages);

      if (!podeFechar) {
        return aviso(interaction, 'Só quem criou a lista (ou um moderador) pode fechá-la.');
      }

      lista.status = 'fechada';
      salvar();
      await interaction.update(opcoesDeEdicao(lista));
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
