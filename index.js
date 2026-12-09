// Bot Discord (Components V2) — /amistoso
// Requer: npm i discord.js   (versão 14.19 ou mais nova)
// O token é lido de process.env (a hospedagem já injeta). Sem .env.

const {
  Client,
  GatewayIntentBits,
  Events,
  SlashCommandBuilder,
  MessageFlags,
  ContainerBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} = require('discord.js');

const TOKEN =
  process.env.TOKEN || process.env.DISCORD_TOKEN || process.env.BOT_TOKEN;

const MAX_LINHA = 6; // jogadores de linha
const MAX_GK = 1; // goleiros

const POSICOES = {
  st: 'Atacante',
  cm: 'Meio campo',
  cdm: 'Volante',
  cb: 'Zagueiro',
  gk: 'Goleiro',
};

// messageId -> Map(userId -> posição)
const listas = new Map();

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

function montarMensagem(jogadores) {
  const linhas =
    [...jogadores]
      .map(([id, pos]) => `<@${id}> (${pos})`)
      .join('\n') || '*Ninguém na lista ainda*';

  const menu = new StringSelectMenuBuilder()
    .setCustomId('amistoso_posicao')
    .setPlaceholder('Escolha sua posição')
    .addOptions(
      ...Object.entries(POSICOES).map(([valor, nome]) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(`${nome} (${valor})`)
          .setValue(valor)
      ),
      new StringSelectMenuOptionBuilder()
        .setLabel('Sair da lista')
        .setValue('sair')
    );

  const container = new ContainerBuilder()
    .addTextDisplayComponents((t) =>
      t.setContent('## LF TO 6 + 1 GK @everyone')
    )
    .addSeparatorComponents((s) =>
      s.setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents((t) =>
      t.setContent(`### Jogadores (${jogadores.size})\n${linhas}`)
    )
    .addSeparatorComponents((s) =>
      s.setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents((t) => t.setContent('**Escolha sua posição**'))
    .addActionRowComponents(new ActionRowBuilder().addComponents(menu))
    .addSeparatorComponents((s) =>
      s.setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents((t) => t.setContent('-# Friendly bot'));

  return container;
}

client.once(Events.ClientReady, async () => {
  console.log(`Online como ${client.user.tag}`);

  const comando = new SlashCommandBuilder()
    .setName('amistoso')
    .setDescription('Abre uma lista para marcar um amistoso');

  try {
    await client.application.commands.set([comando.toJSON()]);
    console.log('Comando /amistoso registrado.');
  } catch (err) {
    console.error('Erro ao registrar o comando:', err);
  }
});

client.on('interactionCreate', async (interaction) => {
  try {
    // /amistoso
    if (interaction.isChatInputCommand() && interaction.commandName === 'amistoso') {
      const jogadores = new Map();

      await interaction.reply({
        components: [montarMensagem(jogadores)],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: ['everyone'] },
      });

      const msg = await interaction.fetchReply();
      listas.set(msg.id, jogadores);
      return;
    }

    // Menu de posição
    if (interaction.isStringSelectMenu() && interaction.customId === 'amistoso_posicao') {
      const jogadores = listas.get(interaction.message.id);

      if (!jogadores) {
        return interaction.reply({
          content: 'Essa lista expirou. Use /amistoso para criar outra.',
          flags: MessageFlags.Ephemeral,
        });
      }

      const escolha = interaction.values[0];
      const userId = interaction.user.id;

      if (escolha === 'sair') {
        jogadores.delete(userId);
      } else {
        // conta vagas sem contar a própria pessoa (ela pode estar trocando de posição)
        const outros = [...jogadores].filter(([id]) => id !== userId);
        const gks = outros.filter(([, p]) => p === 'gk').length;
        const linha = outros.length - gks;

        if (escolha === 'gk' && gks >= MAX_GK) {
          return interaction.reply({
            content: 'A vaga de goleiro já foi preenchida.',
            flags: MessageFlags.Ephemeral,
          });
        }
        if (escolha !== 'gk' && linha >= MAX_LINHA) {
          return interaction.reply({
            content: 'As 6 vagas de linha já foram preenchidas.',
            flags: MessageFlags.Ephemeral,
          });
        }

        jogadores.set(userId, escolha); // mantém a ordem se já estava na lista
      }

      await interaction.update({
        components: [montarMensagem(jogadores)],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
    }
  } catch (err) {
    console.error(err);
  }
});

client.login(TOKEN);
