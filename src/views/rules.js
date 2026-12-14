const {
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} = require('discord.js');
const config = require('../config');
const { clip } = require('../utils/text');

const DEFAULT_RULES = [
  'Be respectful to everyone. No harassment, hate speech or toxicity.',
  'No spam, self-promotion or unwanted advertising.',
  'Keep conversations in the correct channels.',
  'No NSFW or illegal content.',
  'Do not share leaked or pirated content.',
  'Follow Discord Terms of Service and Community Guidelines.',
  'Listen to the staff team. Their decisions are final.',
];

// Ready-made rules for a Minecraft resource creator (textures, GUIs, server setups).
// Used by /rules when no custom text is given. Keep each section short (all text shares ~3800 chars).
const DEFAULT_SECTIONS = [
  {
    title: '📜 General Rules',
    body: [
      '**1.** Be respectful to everyone. No harassment, hate speech or toxicity.',
      '**2.** No spam, caps abuse or unwanted pings.',
      '**3.** Keep conversations in the correct channels.',
      '**4.** No NSFW, illegal or disturbing content.',
      '**5.** Follow the Discord Terms of Service and Community Guidelines.',
    ].join('\n'),
  },
  {
    title: '🛒 Products & Licenses',
    body: [
      '**1.** Do not leak, resell, share or redistribute our textures, GUIs, server setups or any other product.',
      '**2.** Do not claim our work as your own or re-upload it anywhere.',
      '**3.** Follow the license listed on each product page.',
      '**4.** Asking for or sharing cracked or leaked copies is an instant ban.',
    ].join('\n'),
  },
  {
    title: '🛠️ Support',
    body: [
      '**1.** Open a ticket for support. Do not DM the owner or staff.',
      '**2.** Verify your purchase first so we can help you faster.',
      '**3.** Describe the issue clearly: product name, version and a screenshot or video.',
      '**4.** Be patient. We reply as fast as we can, but not 24/7.',
    ].join('\n'),
  },
  {
    title: '📢 Promotion & Commissions',
    body: [
      '**1.** No self-promotion, server ads or Discord invites without staff permission.',
      '**2.** Commission requests go through tickets only, not public channels or DMs.',
      '**3.** Showing your server or build using our products is welcome in the right channel.',
    ].join('\n'),
  },
  {
    title: '⚖️ Moderation',
    body: [
      '**1.** Staff decisions are final. Do not argue in public channels.',
      '**2.** Punishments range from a warning to a permanent ban, depending on the rule broken.',
      '**3.** If you think a punishment was a mistake, open a ticket to appeal.',
      '**4.** Not knowing the rules is not an excuse.',
    ].join('\n'),
  },
];

// ["a", "b"] -> "**1.** a\n**2.** b"
function formatRules(rules) {
  return rules.map((rule, i) => `**${i + 1}.** ${rule}`).join('\n');
}

const image = (url) => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));

// Limits for custom sections. All text in one message shares a 4000 character limit.
const MAX_SECTIONS = 10;
const textBudget = () => config.maxMessageText - 200; // keeps room for the footer text

// One section as text: "## Title\nbody".
function sectionText(part) {
  const head = part.title ? `## ${clip(part.title, 100)}` : '';
  return [head, part.body].filter(Boolean).join('\n');
}

const sectionsSize = (sections) => sections.reduce((n, part) => n + sectionText(part).length, 0);

// Rules panel.
//  - sections: [{ title, body }, ...] -> every section is its own title + description inside one card
//  - or the old way: title + rules (numbered list)
//  - banner: image on top, footer: small text at the bottom, footerImage: image under the footer text
function buildRules({ title = 'Server Rules', rules = DEFAULT_RULES, sections, banner, footer, footerImage }) {
  const parts = sections?.length ? sections : [{ title, body: formatRules(rules) }];
  const components = [];

  if (banner) components.push(image(banner));

  // Only when the text would be too long, every section is cut to an equal slice.
  let contents = parts.map(sectionText);
  if (contents.reduce((n, c) => n + c.length, 0) > textBudget()) {
    const slice = Math.floor(textBudget() / parts.length);
    contents = contents.map((c) => clip(c, slice));
  }

  const container = new ContainerBuilder();
  contents.forEach((content, i) => {
    if (i > 0) container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(content));
  });
  components.push(container);

  if (footer) components.push(new TextDisplayBuilder().setContent(clip(footer, 190)));
  if (footerImage) components.push(image(footerImage));

  return { components, flags: MessageFlags.IsComponentsV2 };
}

module.exports = {
  buildRules,
  formatRules,
  sectionsSize,
  textBudget,
  MAX_SECTIONS,
  DEFAULT_RULES,
  DEFAULT_SECTIONS,
};
