/**
 * mockDatabase.js
 * Local anime mock database — no external APIs required.
 * Structured to match the normalized AniList data model used throughout the app.
 */

const makeAnime = (id, title, desc, genre, score, episodes, year, maturity, unsplashId, backdropId) => ({
  id,
  anilistId: id,
  idMal: id,
  mal_id: id,
  title,
  englishTitle: title,
  romajiTitle: title,
  desc,
  backdrop: `https://images.unsplash.com/photo-${backdropId}?w=1920&auto=format&fit=crop&q=80`,
  poster: `https://images.unsplash.com/photo-${unsplashId}?w=400&auto=format&fit=crop&q=80`,
  coverImage: {
    extraLarge: `https://images.unsplash.com/photo-${unsplashId}?w=400&auto=format&fit=crop&q=80`,
    large: `https://images.unsplash.com/photo-${unsplashId}?w=250&auto=format&fit=crop&q=80`,
  },
  rating: `${score}% Match`,
  score,
  maturity,
  episodes,
  duration: `${episodes} Ep`,
  year,
  genres: [genre, 'Anime'],
  format: 'TV',
  status: 'FINISHED',
});

// ─── Trending ────────────────────────────────────────────────────────────────
export const trendingAnime = [
  makeAnime(101, 'Solo Leveling S2', 'Sung Jinwoo becomes the world\'s most powerful hunter, facing threats that shake the entire world.', 'Action', 99, 13, 2025, 'TV-MA', '1578632767115-351597cf2477', '1578632767115-351597cf2477'),
  makeAnime(102, 'Cyberpunk: Edgerunners S2', 'A new street kid tears through Night City in a desperate bid for survival and power.', 'Sci-Fi', 98, 10, 2026, 'TV-MA', '1518709268805-4e9042af9f23', '1518709268805-4e9042af9f23'),
  makeAnime(103, 'Jujutsu Kaisen S3', 'Yuji and his allies face increasingly powerful cursed spirits threatening humanity.', 'Action', 97, 24, 2025, 'TV-MA', '1607604276583-eef5d076aa5f', '1607604276583-eef5d076aa5f'),
  makeAnime(104, 'Demon Slayer: Infinity Arc', 'Tanjiro faces the most terrifying demon clan at the edge of the infinite castle.', 'Action', 96, 12, 2026, 'TV-14', '1534447677768-be436bb09401', '1534447677768-be436bb09401'),
  makeAnime(105, 'Spy x Family S3', 'Agent Twilight juggles an impossible spy mission with his unconventional fake family.', 'Comedy', 95, 13, 2025, 'TV-PG', '1509198397868-475647b2a1e5', '1509198397868-475647b2a1e5'),
  makeAnime(106, 'Mushoku Tensei S3', 'Rudeus continues his journey of redemption and self-discovery across the magical world.', 'Fantasy', 94, 12, 2025, 'TV-MA', '1578632767115-351597cf2477', '1607604276583-eef5d076aa5f'),
  makeAnime(107, 'Frieren: Beyond Journey\'s End', 'An elven mage reflects on a lifetime of adventure while continuing her journey northward.', 'Fantasy', 99, 28, 2024, 'TV-PG', '1534447677768-be436bb09401', '1509198397868-475647b2a1e5'),
  makeAnime(108, 'Re:ZERO S3', 'Subaru and the Witch\'s Sanctuary — uncovering the deepest secrets of his return-by-death power.', 'Fantasy', 93, 13, 2025, 'TV-14', '1518709268805-4e9042af9f23', '1534447677768-be436bb09401'),
  makeAnime(109, 'The Apothecary Diaries S3', 'Maomao continues unraveling court intrigues with her unmatched pharmaceutical intellect.', 'Mystery', 95, 24, 2025, 'TV-PG', '1509198397868-475647b2a1e5', '1578632767115-351597cf2477'),
  makeAnime(110, 'Overlord S5', 'Ainz Ooal Gown expands his undead dominion in a new world of alliances and betrayals.', 'Fantasy', 91, 13, 2026, 'TV-MA', '1607604276583-eef5d076aa5f', '1518709268805-4e9042af9f23'),
];

// ─── TV Shows ─────────────────────────────────────────────────────────────────
export const tvShowsAnime = [
  makeAnime(201, 'Attack on Titan: Final Chapter', 'The ultimate battle for the world as titans clash with armies in Eren\'s apocalyptic plan.', 'Action', 99, 12, 2024, 'TV-MA', '1578632767115-351597cf2477', '1607604276583-eef5d076aa5f'),
  makeAnime(202, 'One Piece: Egghead Arc', 'Luffy and crew face Dr. Vegapunk and the World Government at the cutting edge of science.', 'Adventure', 94, 48, 2024, 'TV-14', '1518709268805-4e9042af9f23', '1509198397868-475647b2a1e5'),
  makeAnime(203, 'My Hero Academia S7', 'The final war arc — heroes and villains clash in an all-out battle for civilization.', 'Action', 92, 21, 2024, 'TV-14', '1509198397868-475647b2a1e5', '1534447677768-be436bb09401'),
  makeAnime(204, 'Vinland Saga S3', 'Thorfinn continues his quest for a land of peace amidst the brutal Norse world.', 'Historical', 96, 24, 2025, 'TV-MA', '1534447677768-be436bb09401', '1578632767115-351597cf2477'),
  makeAnime(205, 'Chainsaw Man S2', 'Denji and new devil hunters face a new Public Safety crisis with horrifying consequences.', 'Action', 93, 12, 2025, 'TV-MA', '1607604276583-eef5d076aa5f', '1518709268805-4e9042af9f23'),
  makeAnime(206, 'Bleach: Thousand-Year Blood War', 'Ichigo and the Soul Reapers face the mighty Quincy army in the final chapter.', 'Action', 97, 13, 2024, 'TV-MA', '1578632767115-351597cf2477', '1509198397868-475647b2a1e5'),
  makeAnime(207, 'Hunter x Hunter Reboot', 'Gon\'s legendary adventure reimagined with stunning new animation for a new generation.', 'Adventure', 98, 24, 2026, 'TV-14', '1534447677768-be436bb09401', '1607604276583-eef5d076aa5f'),
  makeAnime(208, 'Black Clover: Judgement Day', 'Asta and Yuno face the Paladins in an ultimate clash to save the Clover Kingdom.', 'Action', 89, 12, 2025, 'TV-14', '1518709268805-4e9042af9f23', '1534447677768-be436bb09401'),
];

// ─── Movies ───────────────────────────────────────────────────────────────────
export const moviesAnime = [
  makeAnime(301, 'Demon Slayer: Kimetsu no Yaiba - To the Swordsmith Village', 'A special theatrical retelling bridging the Entertainment and Swordsmith Village arcs.', 'Action', 95, 1, 2023, 'TV-14', '1578632767115-351597cf2477', '1518709268805-4e9042af9f23'),
  makeAnime(302, 'Your Name. [4K Remaster]', 'Two teenagers share a mysterious connection as they swap bodies across time.', 'Romance', 99, 1, 2024, 'TV-PG', '1509198397868-475647b2a1e5', '1578632767115-351597cf2477'),
  makeAnime(303, 'Weathering With You', 'A boy escapes to Tokyo and befriends a girl who can stop the rain — at a price.', 'Romance', 94, 1, 2019, 'TV-PG', '1534447677768-be436bb09401', '1509198397868-475647b2a1e5'),
  makeAnime(304, 'Dragon Ball Super: Super Hero', 'Gohan and Piccolo defend Earth from a revived Red Ribbon Army with new power.', 'Action', 88, 1, 2022, 'TV-PG', '1607604276583-eef5d076aa5f', '1534447677768-be436bb09401'),
  makeAnime(305, 'Spirited Away [Remastered]', 'A young girl enters a mysterious spirit world to save her parents from a witch\'s curse.', 'Fantasy', 99, 1, 2024, 'TV-PG', '1518709268805-4e9042af9f23', '1607604276583-eef5d076aa5f'),
  makeAnime(306, 'Princess Mononoke [Remastered]', 'A warrior prince is caught between industrial humans and the ancient forest gods.', 'Fantasy', 98, 1, 2024, 'TV-MA', '1578632767115-351597cf2477', '1518709268805-4e9042af9f23'),
  makeAnime(307, 'Sword Art Online: Progressive - Scherzo of Deep Night', 'Kirito and Asuna descend into the haunting fourth floor of Aincrad.', 'Action', 84, 1, 2022, 'TV-14', '1509198397868-475647b2a1e5', '1578632767115-351597cf2477'),
  makeAnime(308, 'One Piece Film: Red [4K]', 'Luffy and crew attend a concert by the legendary singer Uta — daughter of Shanks.', 'Adventure', 91, 1, 2022, 'TV-PG', '1534447677768-be436bb09401', '1509198397868-475647b2a1e5'),
];

// ─── New & Popular ────────────────────────────────────────────────────────────
export const newPopularAnime = [
  makeAnime(401, 'Kaiju No. 8', 'A 32-year-old trash collector turns into a kaiju to protect the city he loves.', 'Action', 94, 12, 2024, 'TV-14', '1607604276583-eef5d076aa5f', '1578632767115-351597cf2477'),
  makeAnime(402, 'Blue Box', 'A badminton player falls for his senpai table tennis star while navigating dorm life.', 'Romance', 88, 13, 2024, 'TV-PG', '1518709268805-4e9042af9f23', '1607604276583-eef5d076aa5f'),
  makeAnime(403, 'Delicious in Dungeon', 'An adventurer party survives a dungeon by cooking and eating the monsters they defeat.', 'Fantasy', 97, 24, 2024, 'TV-14', '1509198397868-475647b2a1e5', '1518709268805-4e9042af9f23'),
  makeAnime(404, 'Dungeon Meshi (Movie)', 'The theatrical movie retelling of the most acclaimed dungeon fantasy of the decade.', 'Fantasy', 96, 1, 2026, 'TV-14', '1534447677768-be436bb09401', '1509198397868-475647b2a1e5'),
  makeAnime(405, 'Re:Monster', 'A man reincarnates as a weak goblin and uses his memory-absorption powers to dominate.', 'Action', 80, 12, 2024, 'TV-MA', '1578632767115-351597cf2477', '1534447677768-be436bb09401'),
  makeAnime(406, 'The Irregular at Magic High School S3', 'Tatsuya and Miyuki face a new terror threatening the peace of the magic world.', 'Sci-Fi', 85, 13, 2024, 'TV-14', '1607604276583-eef5d076aa5f', '1578632767115-351597cf2477'),
  makeAnime(407, 'Full Clearing Another World', 'A gamer reincarnated as a powerless hero uses game knowledge to overcome impossible odds.', 'Fantasy', 87, 13, 2024, 'TV-14', '1518709268805-4e9042af9f23', '1534447677768-be436bb09401'),
  makeAnime(408, 'Unnamed Memory', 'A prince under a deadly curse seeks out the most powerful witch to break his fate.', 'Fantasy', 82, 13, 2024, 'TV-14', '1509198397868-475647b2a1e5', '1607604276583-eef5d076aa5f'),
  makeAnime(409, 'Train to the End of the World', 'Girls on a post-apocalyptic train journey through a surreal Japan to find their friend.', 'Adventure', 85, 13, 2024, 'TV-14', '1534447677768-be436bb09401', '1518709268805-4e9042af9f23'),
  makeAnime(410, 'Astro Note', 'An alien chef moves into a Tokyo apartment and discovers an unexpected connection to Earth.', 'Romance', 79, 12, 2024, 'TV-PG', '1578632767115-351597cf2477', '1509198397868-475647b2a1e5'),
];

// ─── Action & Sci-Fi Universe ─────────────────────────────────────────────────
export const actionSciFiAnime = [
  makeAnime(501, 'Mobile Suit Gundam: Witch from Mercury S3', 'Suletta faces the corporations that rule space in a duel with no equal.', 'Sci-Fi', 91, 12, 2025, 'TV-14', '1518709268805-4e9042af9f23', '1578632767115-351597cf2477'),
  makeAnime(502, 'Trigun Stampede S2', 'Vash the Stampede\'s past is finally revealed as the true threat to the planet emerges.', 'Sci-Fi', 88, 13, 2025, 'TV-MA', '1607604276583-eef5d076aa5f', '1518709268805-4e9042af9f23'),
  makeAnime(503, 'Overgeared', 'The legendary gamer Grid forges godly items and builds an empire in the VR world.', 'Action', 87, 12, 2024, 'TV-14', '1509198397868-475647b2a1e5', '1607604276583-eef5d076aa5f'),
  makeAnime(504, 'Steel Ball Run', 'A transcontinental horse race across 19th century America hides a world-altering secret.', 'Action', 97, 24, 2026, 'TV-MA', '1534447677768-be436bb09401', '1509198397868-475647b2a1e5'),
  makeAnime(505, 'Evangelion: New Theatrical Edition', 'The complete rebuilt saga of Shinji, the Angels, and the end of the world.', 'Sci-Fi', 96, 4, 2021, 'TV-MA', '1578632767115-351597cf2477', '1534447677768-be436bb09401'),
];

// ─── Fantasy & Supernatural ───────────────────────────────────────────────────
export const fantasySupernaturalAnime = [
  makeAnime(601, 'Wistoria: Wand and Sword', 'A swordsman with no magic enrolls in a magic academy and fights to reach the top.', 'Fantasy', 86, 12, 2024, 'TV-14', '1607604276583-eef5d076aa5f', '1578632767115-351597cf2477'),
  makeAnime(602, 'Sorcerous Stabber Orphen Reboot S4', 'Orphen continues his journey to unravel the truth of his master and his cursed sister.', 'Fantasy', 80, 13, 2025, 'TV-14', '1518709268805-4e9042af9f23', '1607604276583-eef5d076aa5f'),
  makeAnime(603, 'The Saint\'s Magic Power is Omnipotent S3', 'Sei continues her work as a Saint and deepens her bond with the Kingdom.', 'Fantasy', 83, 12, 2025, 'TV-PG', '1509198397868-475647b2a1e5', '1518709268805-4e9042af9f23'),
  makeAnime(604, 'In the Land of Leadale', 'A girl wakes up in the world of her favorite MMORPG 200 years after her character\'s prime.', 'Fantasy', 78, 12, 2022, 'TV-PG', '1534447677768-be436bb09401', '1509198397868-475647b2a1e5'),
  makeAnime(605, 'Shadows House S3', 'Emilico and Kate uncover the darkest secrets of the House of Shadows and its masters.', 'Mystery', 89, 13, 2025, 'TV-14', '1578632767115-351597cf2477', '1534447677768-be436bb09401'),
];

// ─── Full Category Pack (for main dashboard) ──────────────────────────────────
export const movieCategories = [
  { title: 'Trending on AniFlix', movies: trendingAnime },
  { title: 'TV Shows', movies: tvShowsAnime },
  { title: 'Anime Movies', movies: moviesAnime },
  { title: 'New & Popular', movies: newPopularAnime },
  { title: 'Action & Sci-Fi Universe', movies: actionSciFiAnime },
  { title: 'Fantasy & Supernatural', movies: fantasySupernaturalAnime },
];

export default movieCategories;
