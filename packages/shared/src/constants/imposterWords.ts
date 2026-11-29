export const IMPOSTER_CATEGORIES = [
  { id: 'food', label: 'Food & Drinks', emoji: '🍕' },
  { id: 'animals', label: 'Animals', emoji: '🦁' },
  { id: 'places', label: 'Places', emoji: '🗺️' },
  { id: 'technology', label: 'Technology', emoji: '💻' },
  { id: 'sports', label: 'Sports', emoji: '⚽' },
  { id: 'movies', label: 'Movies', emoji: '🎬' },
  { id: 'everyday-objects', label: 'Everyday Objects', emoji: '🔑' },
  { id: 'famous-personalities', label: 'Famous Personalities', emoji: '🌟' },
  { id: 'bangladesh', label: 'Bangladesh', emoji: '🇧🇩' },
  { id: 'university-life', label: 'University Life', emoji: '🎓' },
  { id: 'nature', label: 'Nature', emoji: '🌿' },
  { id: 'transportation', label: 'Transportation', emoji: '🚀' },
  { id: 'professions', label: 'Professions', emoji: '👨‍⚕️' },
  { id: 'entertainment', label: 'Entertainment', emoji: '🎮' },
] as const;

export type ImposterCategoryId = (typeof IMPOSTER_CATEGORIES)[number]['id'];
export type ImposterWordDifficulty = 'easy' | 'medium' | 'hard';

export interface ImposterWordBankEntry {
  easy: string[];
  medium: string[];
  hard: string[];
}

export const IMPOSTER_WORD_BANK: Record<ImposterCategoryId, ImposterWordBankEntry> = {
  food: {
    easy: [
      'Pizza', 'Burger', 'Biryani', 'Ice Cream', 'Sushi', 'Pasta', 'Chocolate', 'Pancake',
      'Sandwich', 'Noodles', 'Mango', 'Coffee', 'Popcorn', 'French Fries', 'Donut', 'Cake',
      'Fried Chicken', 'Watermelon',
    ],
    medium: [
      'Croissant', 'Ramen', 'Tacos', 'Lasagna', 'Cheesecake', 'Avocado Toast', 'Shawarma',
      'Dumplings', 'Waffles', 'Milkshake', 'Falafel', 'Risotto', 'Guacamole', 'Tiramisu',
      'Poutine', 'Churros',
    ],
    hard: [
      'Truffle', 'Saffron', 'Bouillabaisse', 'Sourdough', 'Kombucha', 'Ceviche', 'Matcha',
      'Cardamom', 'Prosciutto', 'Artichoke', 'Gnocchi', 'Pistachio', 'Baklava', 'Kimchi',
      'Miso', 'Espresso',
    ],
  },
  animals: {
    easy: [
      'Lion', 'Elephant', 'Penguin', 'Dolphin', 'Tiger', 'Giraffe', 'Monkey', 'Panda',
      'Kangaroo', 'Eagle', 'Shark', 'Rabbit', 'Owl', 'Crocodile', 'Flamingo', 'Zebra',
      'Turtle', 'Peacock',
    ],
    medium: [
      'Chameleon', 'Octopus', 'Cheetah', 'Hedgehog', 'Koala', 'Platypus', 'Sloth',
      'Raccoon', 'Pelican', 'Meerkat', 'walrus', 'Porcupine', 'Ostrich', 'Piranha',
      'Lobster', 'Jellyfish',
    ],
    hard: [
      'Axolotl', 'Narwhal', 'Pangolin', 'Chinchilla', 'Capybara', 'Lemur', 'Mongoose',
      'Albatross', 'Firefly', 'Salamander', 'Manta Ray', 'Armadillo', 'Tarantula', 'Barracuda',
      'Gazelle', 'Puffin',
    ],
  },
  places: {
    easy: [
      'Beach', 'Airport', 'Hospital', 'Library', 'Cinema', 'Supermarket', 'School', 'Museum',
      'Restaurant', 'Stadium', 'Park', 'Hotel', 'Train Station', 'Zoo', 'Gym', 'Bakery',
      'Pharmacy', 'Bridge',
    ],
    medium: [
      'Aquarium', 'Observatory', 'Amusement Park', 'Subway', 'Rooftop', 'Lighthouse',
      'Casino', 'Bowling Alley', 'Night Market', 'Ski Resort', 'Skate Park', 'Art Gallery',
      'Courthouse', 'Botanical Garden', 'Arcade', 'Campground',
    ],
    hard: [
      'Catacombs', 'Embassy', 'Planetarium', 'Observatory', 'Monastery', 'Fjord',
      'Labyrinth', 'Vineyard', 'Archipelago', 'Sanctuary', 'Bazaar', 'Peninsula',
      'Greenhouse', 'Harbor', 'Glacier', 'Canyon',
    ],
  },
  technology: {
    easy: [
      'Smartphone', 'Laptop', 'Headphones', 'Keyboard', 'Mouse', 'Camera', 'Television',
      'Smartwatch', 'Charger', 'Printer', 'Wi-Fi', 'Microphone', 'Speaker', 'Tablet',
      'USB Drive', 'Drone', 'Battery', 'Router',
    ],
    medium: [
      'Bluetooth', 'Cloud Storage', 'Virtual Reality', 'Firewall', 'Algorithm', 'Screenshot',
      'Podcast', 'Touchscreen', 'Password', 'GPS', 'Webcam', 'Graphics Card', 'Browser',
      'Dark Mode', 'Emoji', 'QR Code',
    ],
    hard: [
      'Encryption', 'Blockchain', 'Quantum Computer', 'Latency', 'Microchip', 'Open Source',
      'Bandwidth', 'API', 'Cache', 'Compiler', 'Neural Network', 'Biometrics', 'Telemetry',
      'Webhook', 'Sandbox', 'Pixel',
    ],
  },
  sports: {
    easy: [
      'Football', 'Cricket', 'Basketball', 'Tennis', 'Badminton', 'Swimming', 'Boxing',
      'Cycling', 'Golf', 'Volleyball', 'Baseball', 'Running', 'Chess', 'Table Tennis',
      'Skateboarding', 'Bowling', 'Karate', 'Hockey',
    ],
    medium: [
      'Archery', 'Gymnastics', 'Fencing', 'Surfing', 'Snowboarding', 'Wrestling', 'Rugby',
      'Marathon', 'Penalty Kick', 'Goalkeeper', 'Referee', 'Trophy', 'Dumbbell', 'Relay Race',
      'Sprint', 'Hurdles',
    ],
    hard: [
      'Decathlon', 'Biathlon', 'Curling', 'Squash', 'Polo', 'Triathlon', 'Offside',
      'Hat-trick', 'Overtime', 'Tiebreaker', 'Draft Pick', 'Underdog', 'Stamina', 'Podium',
      'Photo Finish', 'Wildcard',
    ],
  },
  movies: {
    easy: [
      'Avengers', 'Titanic', 'Inception', 'Frozen', 'Jurassic Park', 'Spider-Man', 'Batman',
      'Harry Potter', 'Toy Story', 'Avatar', 'The Lion King', 'Interstellar', 'Joker',
      'Barbie', 'Shrek', 'Finding Nemo', 'Iron Man', 'Star Wars',
    ],
    medium: [
      'Parasite', 'Gladiator', 'The Matrix', 'Shutter Island', 'La La Land', 'Spirited Away',
      'Dune', 'Oppenheimer', 'Pulp Fiction', 'Forrest Gump', 'Whiplash', 'Up', 'Coco',
      'The Godfather', 'Get Out', 'Knives Out',
    ],
    hard: [
      'Plot Twist', 'Cliffhanger', 'Cameo', 'Flashback', 'Sequel', 'Soundtrack', 'Montage',
      'Stunt Double', 'Director Cut', 'Foreshadowing', 'Box Office', 'Premiere', 'Spoiler',
      'Antagonist', 'Cinema Verite', 'Credits',
    ],
  },
  'everyday-objects': {
    easy: [
      'Umbrella', 'Backpack', 'Sunglasses', 'Toothbrush', 'Pillow', 'Mirror', 'Wallet',
      'Scissors', 'Candle', 'Keychain', 'Blanket', 'Water Bottle', 'Clock', 'Flashlight',
      'Notebook', 'Spoon', 'Shoes', 'Helmet',
    ],
    medium: [
      'Thermos', 'Stapler', 'Padlock', 'Extension Cord', 'Measuring Tape', 'Alarm Clock',
      'Paperclip', 'Suitcase', 'Towel', 'Earplugs', 'Lint Roller', 'Bookmark', 'Coaster',
      'Magnifying Glass', 'Rubber Band', 'Lantern',
    ],
    hard: [
      'Hourglass', 'Compass', 'Metronome', 'Corkscrew', 'Barometer', 'Kaleidoscope',
      'Paperweight', 'Chisel', 'Telescope', 'Typewriter', 'Pendulum', 'Carabiner',
      'Abacus', 'Tripod', 'Sieve', 'Anvil',
    ],
  },
  'famous-personalities': {
    easy: [
      'Lionel Messi', 'Cristiano Ronaldo', 'Taylor Swift', 'Albert Einstein', 'Elon Musk',
      'Michael Jackson', 'Shakib Al Hasan', 'Leonardo DiCaprio', 'Serena Williams',
      'Bill Gates', 'Oprah Winfrey', 'Shah Rukh Khan', 'Virat Kohli', 'Usain Bolt',
      'Beyonce', 'Stephen Hawking', 'Tom Cruise', 'Adele',
    ],
    medium: [
      'Nikola Tesla', 'Marie Curie', 'Keanu Reeves', 'Christopher Nolan', 'Neymar',
      'Kobe Bryant', 'Zendaya', 'Steve Jobs', 'Emma Watson', 'A.R. Rahman', 'Bruce Lee',
      'Muhammad Ali', 'Charlie Chaplin', 'Walt Disney', 'Freddie Mercury', 'Mozart',
    ],
    hard: [
      'Ada Lovelace', 'Alan Turing', 'Aristotle', 'Cleopatra', 'Leonardo da Vinci',
      'Pablo Picasso', 'Frida Kahlo', 'Galileo', 'Socrates', 'Napoleon', 'Shakespeare',
      'Isaac Newton', 'Charles Darwin', 'Beethoven', 'Archimedes', 'Confucius',
    ],
  },
  bangladesh: {
    easy: [
      'Rickshaw', 'Sundarbans', 'Coxs Bazar', 'Fuchka', 'Hilsa', 'Padma Bridge', 'Dhaka',
      'Chai', 'Jhalmuri', 'Sylhet', 'Shaheed Minar', 'Cricket', 'Pohela Boishakh', 'Lungi',
      'Biryani', 'Sajek', 'Tea Garden', 'CNG',
    ],
    medium: [
      'Kacchi', 'Chotpoti', 'Royal Bengal Tiger', 'Lalbagh Fort', 'Ahsan Manzil',
      'Kuakata', 'Saint Martin', 'Panta Bhat', 'Jamuna', 'Victory Day', 'Ekushay',
      'Shat Gambuj', 'Bazar', 'Pitha', 'Launch', 'Tong',
    ],
    hard: [
      'Jamdani', 'Nakshi Kantha', 'Baul', 'Sundori Tree', 'Haor', 'Chittagong Hill Tracts',
      'Mahasthangarh', 'Paharpur', 'Sonargaon', 'Bhashani', 'Kazi Nazrul', 'Rabindranath',
      'Monsoon', 'Delta', 'Rickshaw Art', 'Shapla',
    ],
  },
  'university-life': {
    easy: [
      'Homework', 'Exam', 'Lecture', 'Cafeteria', 'Backpack', 'Library', 'Professor',
      'Graduation', 'Notebook', 'Dormitory', 'Project', 'Assignment', 'Scholarship',
      'Campus', 'Lab', 'Quiz', 'Break', 'Attendance',
    ],
    medium: [
      'All-Nighter', 'Group Project', 'Deadline', 'Presentation', 'Internship', 'Semester',
      'Syllabus', 'Transcript', 'Midterm', 'Thesis', 'Study Group', 'Dean', 'Alumni',
      'Orientation', 'Club Fair', 'Procrastination',
    ],
    hard: [
      'Plagiarism', 'Dissertation', 'Peer Review', 'Curriculum', 'Prerequisite', 'Sabbatical',
      'Valedictorian', 'Tuition', 'Grant', 'Citation', 'Seminar', 'Colloquium',
      'Hypothesis', 'Burnout', 'Curve', 'Accreditation',
    ],
  },
  nature: {
    easy: [
      'Waterfall', 'Volcano', 'Rainbow', 'Mountain', 'Forest', 'Ocean', 'Desert', 'Sunset',
      'Thunderstorm', 'Snowflake', 'River', 'Island', 'Moon', 'Cloud', 'Tornado', 'Flower',
      'Tree', 'Star',
    ],
    medium: [
      'Aurora', 'Coral Reef', 'Glacier', 'Avalanche', 'Eclipse', 'Horizon', 'Meadow',
      'Mangrove', 'Geyser', 'Tide', 'Canyon', 'Oasis', 'Mist', 'Monsoon', 'Pebble', 'Dune',
    ],
    hard: [
      'Photosynthesis', 'Bioluminescence', 'Permafrost', 'Equinox', 'Solstice', 'Estuary',
      'Tectonic', 'Canopy', 'Stalactite', 'Mirage', 'Tsunami', 'Erosion', 'Biodiversity',
      'Ecosystem', 'Atmospheric', 'Supernova',
    ],
  },
  transportation: {
    easy: [
      'Airplane', 'Train', 'Bicycle', 'Bus', 'Motorcycle', 'Boat', 'Subway', 'Helicopter',
      'Taxi', 'Rocket', 'Scooter', 'Truck', 'Ship', 'Ferry', 'Tram', 'Ambulance',
      'Fire Truck', 'Car',
    ],
    medium: [
      'Submarine', 'Hot Air Balloon', 'Cable Car', 'Speedboat', 'Sailboat', 'Bullet Train',
      'Hovercraft', 'Skateboard', 'Cargo Ship', 'Cruise', 'Jet Ski', 'Tractor', 'Van',
      'Monorail', 'Rickshaw', 'Glider',
    ],
    hard: [
      'Zeppelin', 'Gondola', 'Catamaran', 'Hydrofoil', 'Maglev', 'Space Shuttle',
      'Autopilot', 'Radar', 'Turbulence', 'Runway', 'Anchor', 'Propeller', 'Cockpit',
      'Odometer', 'Transmission', 'Chassis',
    ],
  },
  professions: {
    easy: [
      'Doctor', 'Teacher', 'Chef', 'Pilot', 'Firefighter', 'Police Officer', 'Artist',
      'Singer', 'Engineer', 'Farmer', 'Photographer', 'Dentist', 'Actor', 'Baker',
      'Mechanic', 'Nurse', 'Driver', 'Lawyer',
    ],
    medium: [
      'Architect', 'Detective', 'Astronaut', 'Journalist', 'Pharmacist', 'Veterinarian',
      'Translator', 'Carpenter', 'Electrician', 'Magician', 'Coach', 'Librarian',
      'Paramedic', 'Bartender', 'Tailor', 'Judge',
    ],
    hard: [
      'Cartographer', 'Archaeologist', 'Cryptographer', 'Sommelier', 'Choreographer',
      'Neurosurgeon', 'Actuary', 'Diplomat', 'Curator', 'Meteorologist', 'Astrophysicist',
      'Economist', 'Forensic', 'Auditor', 'Conductor', 'Optometrist',
    ],
  },
  entertainment: {
    easy: [
      'Video Game', 'Concert', 'Karaoke', 'Board Game', 'Magic Show', 'Comedy', 'Podcast',
      'Circus', 'Festival', 'Arcade', 'TikTok', 'YouTube', 'Playlist', 'Party',
      'Crossword', 'Puzzle', 'Dance', 'Cartoon',
    ],
    medium: [
      'Escape Room', 'Stand-Up', 'Cosplay', 'Esports', 'Livestream', 'Bingo', 'Trivia Night',
      'Talent Show', 'Puppet Show', 'Improvisation', 'Riddle', 'Charades', 'Laser Tag',
      'DJ Set', 'Anime', 'Vinyl Record',
    ],
    hard: [
      'Easter Egg', 'Speedrun', 'Cliffhanger', 'Pantomime', 'Ventriloquist', 'Acrobatics',
      'Satire', 'Encore', 'Spotlight', 'Backstage', 'Syndication', 'Box Set',
      'Fan Fiction', 'Parody', 'Matinee', 'Overture',
    ],
  },
};

export function pickImposterWord(params: {
  category: ImposterCategoryId | 'all' | 'custom';
  difficulty: ImposterWordDifficulty | 'mixed';
  customWords?: string[];
  usedWords?: string[];
}): { word: string; categoryLabel: string } {
  const used = new Set((params.usedWords ?? []).map((w) => w.trim().toLowerCase()));

  if (params.category === 'custom' && params.customWords && params.customWords.length > 0) {
    const cleaned = params.customWords.map((w) => w.trim()).filter(Boolean);
    const fresh = cleaned.filter((w) => !used.has(w.toLowerCase()));
    const pool = fresh.length > 0 ? fresh : cleaned;
    return {
      word: pool[Math.floor(Math.random() * pool.length)]!,
      categoryLabel: 'Custom Pack',
    };
  }

  const catEntry =
    params.category === 'all' || params.category === 'custom'
      ? IMPOSTER_CATEGORIES[Math.floor(Math.random() * IMPOSTER_CATEGORIES.length)]!
      : IMPOSTER_CATEGORIES.find((c) => c.id === params.category) ?? IMPOSTER_CATEGORIES[0]!;

  const bank = IMPOSTER_WORD_BANK[catEntry.id];
  let candidates: string[];
  if (params.difficulty === 'mixed') {
    candidates = [...bank.easy, ...bank.medium, ...bank.hard];
  } else {
    candidates = [...bank[params.difficulty]];
  }

  const fresh = candidates.filter((w) => !used.has(w.toLowerCase()));
  const pool = fresh.length > 0 ? fresh : candidates;
  return {
    word: pool[Math.floor(Math.random() * pool.length)]!,
    categoryLabel: catEntry.label,
  };
}
