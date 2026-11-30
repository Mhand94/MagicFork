/**
 * Jeu de données de démonstration pour le « Restaurant Démo » : de quoi montrer tous les onglets.
 *
 * Usage : pnpm db:seed-showcase            remplit le restaurant (un mois d'activité, une semaine à venir)
 *         pnpm db:seed-showcase --clear    retire tout ce que ce script a ajouté
 *
 * Ce qui est créé : trois serveurs et leurs carrés, des réservations passées et à venir (donc un
 * fichier clients), les appels de l'agent vocal avec leur transcription, des passages de tables pour
 * les rapports, et quatre avis d'exemple (marqués « démonstration », pas des avis Google).
 * Tous les numéros de téléphone sont fictifs (plage 06 39 98 réservée à la fiction).
 *
 * ATTENTION : remplace les serveurs, les réservations, les appels et les avis du restaurant de
 * démonstration. Ne touche pas au plan de salle ; pour les tables déjà occupées, seule l'heure
 * d'installation est rafraîchie quand elle date de plus de trois heures (voir pnpm db:seed-floor).
 * Refuse de s'exécuter hors base locale.
 */
import { existsSync } from "node:fs";

import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL manquante : complétez apps/web/.env.local.");

const host = new URL(databaseUrl).hostname;
if (process.env.NODE_ENV === "production" || !["127.0.0.1", "localhost", "::1"].includes(host)) {
  console.error("❌ Script réservé au développement sur une base locale.");
  process.exit(1);
}

const RESTAURANT_NAME = "Restaurant Démo";
const ZONE = "Europe/Paris";
const DAYS_BACK = 30;
const DAYS_AHEAD = 7;

const SERVERS = [
  { name: "Sarah", color: "#9b8cf0" },
  { name: "Karim", color: "#5aa9e6" },
  { name: "Léa", color: "#e6b93a" },
];

// Clients fictifs ; les premiers reviennent souvent (habitués).
const CLIENTS = [
  { name: "Martin", phone: "+33639980101", weight: 7 },
  { name: "Durand", phone: "+33639980102", weight: 6 },
  { name: "Lefèvre", phone: "+33639980103", weight: 5 },
  { name: "Benali", phone: "+33639980104", weight: 4 },
  { name: "Rossi", phone: "+33639980105", weight: 4 },
  { name: "Nguyen", phone: "+33639980106", weight: 3 },
  { name: "Moreau", phone: "+33639980107", weight: 3 },
  { name: "Garcia", phone: "+33639980108", weight: 2 },
  { name: "Petit", phone: "+33639980109", weight: 2 },
  { name: "Roux", phone: "+33639980110", weight: 2 },
  { name: "Fontaine", phone: null, weight: 2 },
  { name: "Marchand", phone: "+33639980112", weight: 1 },
  { name: "Colin", phone: "+33639980113", weight: 1 },
  { name: "Haddad", phone: "+33639980114", weight: 1 },
];
const NOTES = [
  "Anniversaire",
  "Chaise haute",
  "Allergie aux fruits à coque",
  "Table au calme",
  "En terrasse si possible",
];
const LUNCH = ["12:00", "12:30", "13:00", "13:30"];
const DINNER = ["19:00", "19:30", "20:00", "20:30", "21:00"];

const REVIEWS = [
  {
    author: "Camille R.",
    rating: 5,
    body: "Accueil parfait et plats excellents. Réservation prise en une minute au téléphone.",
    daysAgo: 2,
  },
  {
    author: "Thomas B.",
    rating: 4,
    body: "Très bonne cuisine, service attentionné. Un peu d'attente un samedi soir.",
    daysAgo: 6,
  },
  {
    author: "Inès M.",
    rating: 5,
    body: "Table prête à l'heure, l'équipe se souvenait de notre anniversaire. Merci !",
    daysAgo: 11,
  },
  {
    author: "Paul D.",
    rating: 4,
    body: "Cadre agréable et carte courte mais soignée. Nous reviendrons.",
    daysAgo: 19,
  },
];

// Générateur pseudo-aléatoire à graine fixe : le jeu de données est le même à chaque lancement.
let seed = 20261130;
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
function pick<T>(items: T[]): T {
  return items[Math.floor(random() * items.length)] as T;
}
const pickClient = () => {
  const total = CLIENTS.reduce((sum, client) => sum + client.weight, 0);
  let roll = random() * total;
  for (const client of CLIENTS) {
    roll -= client.weight;
    if (roll <= 0) return client;
  }
  return CLIENTS[0]!;
};

type DemoTable = { id: string; label: string; seats: number | null };

const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });

async function main() {
  const [restaurant] = await sql<
    { id: string }[]
  >`select id from restaurants where name = ${RESTAURANT_NAME}`;
  if (!restaurant) throw new Error(`« ${RESTAURANT_NAME} » introuvable : lancez d'abord pnpm db:seed.`);
  const restaurantId = restaurant.id;

  // On repart toujours d'une base propre : le script peut être relancé sans doublons.
  await sql`delete from reservations where restaurant_id = ${restaurantId}`;
  await sql`delete from calls where restaurant_id = ${restaurantId}`;
  await sql`delete from servers where restaurant_id = ${restaurantId}`;
  await sql`delete from reviews where restaurant_id = ${restaurantId} and source = 'demo'`;
  await sql`delete from table_events where restaurant_id = ${restaurantId} and people = 0 and type = 'table_occupied'`;

  if (process.argv.includes("--clear")) {
    console.log("✅ Données de démonstration retirées (serveurs, réservations, appels, avis d'exemple).");
    return;
  }

  const tables = await sql<{ id: string; label: string; seats: number | null }[]>`
    select id, label, seats from dining_tables where restaurant_id = ${restaurantId} order by length(label), label`;
  if (tables.length === 0) throw new Error("Aucune table : lancez d'abord pnpm db:seed-floor.");

  // ---- Service en cours : les tables occupées depuis plus de trois heures (simulation de la veille)
  // repartent d'une installation récente, pour que les durées affichées sur le plan restent crédibles.
  await sql`
    update table_status set occupied_since = now() - make_interval(mins => (10 + floor(random() * 65))::int), updated_at = now()
    where restaurant_id = ${restaurantId} and status = 'occupied' and occupied_since < now() - interval '3 hours'`;

  // ---- Équipe : trois carrés de tables voisines.
  const perServer = Math.ceil(tables.length / SERVERS.length);
  for (const [index, server] of SERVERS.entries()) {
    const [row] = await sql<{ id: string }[]>`
      insert into servers (restaurant_id, name, color, created_at)
      values (${restaurantId}, ${server.name}, ${server.color}, now() - make_interval(days => 60, secs => ${-index}))
      returning id`;
    const square = tables.slice(index * perServer, (index + 1) * perServer).map((table) => table.id);
    if (row && square.length > 0) {
      await sql`update dining_tables set server_id = ${row.id} where id in ${sql(square)}`;
    }
  }

  const [{ today } = { today: "" }] = await sql<{ today: string }[]>`
    select to_char(now() at time zone ${ZONE}, 'YYYY-MM-DD') as today`;
  const dayAt = (offset: number) => {
    const day = new Date(`${today}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + offset);
    return day.toISOString().slice(0, 10);
  };

  // ---- Réservations : chaque service remplit des tables différentes.
  let reservations = 0;
  let callCount = 0;
  const book = async (offset: number, time: string, free: DemoTable[]) => {
    const client = pickClient();
    const partySize = 2 + Math.floor(random() * 5);
    const fits = free.filter((table) => (table.seats ?? 4) >= partySize);
    const table = fits[0] ?? free[0];
    if (!table) return;
    free.splice(free.indexOf(table), 1);

    const past = offset < 0;
    const roll = random();
    const status = !past ? "confirmed" : roll < 0.05 ? "no_show" : roll < 0.12 ? "cancelled" : "completed";
    const byAgent = random() < 0.68;
    const notes = random() < 0.18 ? pick(NOTES) : null;
    const when = `${dayAt(offset)} ${time}`;
    // La réservation a été prise un à trois jours avant, en journée.
    const takenDaysBefore = 1 + Math.floor(random() * 3);
    // Jamais dans le futur : une réservation de la semaine prochaine a été prise ces derniers jours.
    const takenOffset = Math.min(offset - takenDaysBefore, -takenDaysBefore);
    const takenAt = `${dayAt(takenOffset)} ${10 + Math.floor(random() * 8)}:${pick(["05", "20", "35", "50"])}`;

    let callId: string | null = null;
    if (byAgent) {
      callCount += 1;
      callId = `seed_${callCount}`;
      const spoken = time
        .replace(":00", " heures")
        .replace(":30", " heures trente")
        .replace(/^(\d+)/, "$1");
      const transcript = [
        {
          role: "agent",
          text: "Bonjour, je suis l'assistant vocal du restaurant. Que puis-je faire pour vous ?",
          plus: 0,
        },
        {
          role: "caller",
          text: `Bonjour, je voudrais une table pour ${partySize} personnes le ${dayAt(offset).slice(8, 10)} à ${spoken}.`,
          plus: 12,
        },
        { role: "agent", text: "C'est possible. À quel nom dois-je réserver ?", plus: 21 },
        {
          role: "caller",
          text: `Au nom de ${client.name}${notes ? `. ${notes}, si possible.` : "."}`,
          plus: 33,
        },
        {
          role: "agent",
          text: `C'est noté, une table pour ${partySize} au nom de ${client.name}. À bientôt !`,
          plus: 44,
        },
      ];
      await sql`
        insert into calls (id, restaurant_id, channel, caller_phone, outcome, transcript, started_at, ended_at)
        select ${callId}, ${restaurantId}, 'phone', ${client.phone}, 'reservation_created',
          (select jsonb_agg(jsonb_build_object('role', line->>'role', 'text', line->>'text',
            'at', to_char((t.at + make_interval(secs => (line->>'plus')::int)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))
           from jsonb_array_elements(${sql.json(transcript)}::jsonb) line),
          t.at, t.at + interval '55 seconds'
        from (select (${takenAt}::timestamp at time zone ${ZONE}) as at) t`;
    }

    await sql`
      insert into reservations (restaurant_id, table_id, guest_name, phone, party_size, starts_at, duration_min,
        status, source, notes, call_id, created_at)
      values (${restaurantId}, ${table.id}, ${client.name}, ${client.phone}, ${partySize},
        ${when}::timestamp at time zone ${ZONE}, 105, ${status}::reservation_status,
        ${byAgent ? "phone_agent" : "staff"}::reservation_source, ${notes}, ${callId},
        ${takenAt}::timestamp at time zone ${ZONE})`;
    reservations += 1;

    // Pour les rapports par serveur : la table a bien été occupée ce jour-là.
    if (status === "completed") {
      await sql`
        insert into table_events (restaurant_id, table_id, type, people, created_at)
        values (${restaurantId}, ${table.id}, 'table_occupied', 0, ${when}::timestamp at time zone ${ZONE})`;
    }
  };

  for (let offset = -DAYS_BACK; offset <= DAYS_AHEAD; offset += 1) {
    const weekend = [5, 6].includes(new Date(`${dayAt(offset)}T12:00:00Z`).getUTCDay());
    const lunch = [...tables];
    const dinner = [...tables];
    const lunchCount = Math.min(lunch.length, 1 + Math.floor(random() * 3));
    const dinnerCount = Math.min(dinner.length, (weekend ? 5 : 3) + Math.floor(random() * 3));
    // Aujourd'hui, on ne remplit que le soir : les réservations « à venir » sont toutes dans le futur.
    if (offset !== 0) for (let i = 0; i < lunchCount; i += 1) await book(offset, pick(LUNCH), lunch);
    for (let i = 0; i < dinnerCount; i += 1) await book(offset, pick(DINNER), dinner);
  }

  // ---- Appels sans réservation : renseignements, appels repris par l'équipe, appels manqués.
  const others = [
    ...Array.from({ length: 7 }, () => ({
      outcome: "information",
      question: "Êtes-vous ouverts le dimanche midi ?",
      answer: "Oui, nous sommes ouverts tous les jours, midi et soir.",
    })),
    ...Array.from({ length: 4 }, () => ({
      outcome: "transferred",
      question: "Je voudrais privatiser la salle pour trente personnes.",
      answer: "Je vous passe un membre de l'équipe, ne quittez pas.",
    })),
    ...Array.from({ length: 2 }, () => ({ outcome: "missed", question: null, answer: null })),
  ];
  for (const other of others) {
    callCount += 1;
    const client = pickClient();
    const at = `${dayAt(-1 - Math.floor(random() * (DAYS_BACK - 1)))} ${10 + Math.floor(random() * 9)}:${pick(["10", "25", "40", "55"])}`;
    const transcript = [
      {
        role: "agent",
        text: "Bonjour, je suis l'assistant vocal du restaurant. Que puis-je faire pour vous ?",
        plus: 0,
      },
      ...(other.question
        ? [
            { role: "caller", text: other.question, plus: 9 },
            { role: "agent", text: other.answer, plus: 17 },
          ]
        : []),
    ];
    await sql`
      insert into calls (id, restaurant_id, channel, caller_phone, outcome, transcript, started_at, ended_at)
      select ${`seed_${callCount}`}, ${restaurantId}, 'phone', ${client.phone}, ${other.outcome}::call_outcome,
        (select jsonb_agg(jsonb_build_object('role', line->>'role', 'text', line->>'text',
          'at', to_char((t.at + make_interval(secs => (line->>'plus')::int)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))
         from jsonb_array_elements(${sql.json(transcript)}::jsonb) line),
        t.at, t.at + interval '25 seconds'
      from (select (${at}::timestamp at time zone ${ZONE}) as at) t`;
  }

  // ---- Avis d'exemple (source « demo » : affichés comme exemples, jamais comme des avis Google).
  for (const [index, review] of REVIEWS.entries()) {
    await sql`
      insert into reviews (restaurant_id, source, external_id, author, rating, body, published_at, created_at)
      values (${restaurantId}, 'demo', ${`demo-${index + 1}`}, ${review.author}, ${review.rating}, ${review.body},
        now() - make_interval(days => ${review.daysAgo}), now() - make_interval(days => ${review.daysAgo}))`;
  }

  console.log(
    `✅ Démonstration prête : ${SERVERS.length} serveurs, ${reservations} réservations, ${callCount} appels, ${REVIEWS.length} avis d'exemple.`,
  );
  console.log("   Pour tout retirer : pnpm db:seed-showcase --clear");
}

try {
  await main();
} finally {
  await sql.end();
}
