
import { Product, Table } from './types';

export const INITIAL_PRODUCTS: Product[] = [
  // Appetizers
  { id: 'app-1', name: 'Pinuneg Skewers (2 pcs)', price: 150, category: 'Appetizers', description: 'Cordillera-style herb chicken sausage', image: 'https://picsum.photos/seed/pinuneg/200/200', stock: 50 },
  { id: 'app-2', name: 'Crispy Ampayang', price: 120, category: 'Appetizers', description: 'Mountain pork cracklings with spicy vinegar dip', image: 'https://picsum.photos/seed/ampayang/200/200', stock: 50 },
  { id: 'app-3', name: 'Kinilaw na Tuna sa Buko', price: 320, category: 'Appetizers', description: 'Fresh tuna, coconut vinegar, heirloom beans, in a coconut shell', image: 'https://picsum.photos/seed/kinilaw/200/200', stock: 50 },
  { id: 'app-4', name: 'Lumpiang Cordillera', price: 180, category: 'Appetizers', description: 'Spring rolls with etag, ubod, and sayote', image: 'https://picsum.photos/seed/lumpia/200/200', stock: 50 },
  { id: 'app-5', name: 'Adobo Mani at Baboy', price: 130, category: 'Appetizers', description: 'Garlic adobo peanuts with crispy adobo flakes', image: 'https://picsum.photos/seed/mani/200/200', stock: 50 },
  { id: 'app-6', name: "Tokwa't Etag", price: 220, category: 'Appetizers', description: 'Fried tofu with sautéed mountain smoked pork and onions', image: 'https://picsum.photos/seed/tokwa/200/200', stock: 50 },
  { id: 'app-7', name: 'Chicharon Bulaklak', price: 240, category: 'Appetizers', description: 'Crispy pork ruffles with sinamak vinegar', image: 'https://picsum.photos/seed/chicharon/200/200', stock: 50 },

  // Soups
  { id: 'soup-1', name: 'Sinenglay na Manok', price: 220, category: 'Soups', description: 'Classic Cordillera ginger chicken soup with etag', image: 'https://picsum.photos/seed/sinenglay/200/200', stock: 50 },
  { id: 'soup-2', name: 'Pochero ng Bundok', price: 260, category: 'Soups', description: 'Highland-style broth with beef, saba banana, and cabbage', image: 'https://picsum.photos/seed/pochero/200/200', stock: 50 },
  { id: 'soup-3', name: 'Sinigang na Baboy sa Bayabas', price: 240, category: 'Soups', description: 'Pork sour soup with native guava', image: 'https://picsum.photos/seed/sinigang-bayabas/200/200', stock: 50 },
  { id: 'soup-4', name: 'Bulalong Baka', price: 250, category: 'Soups', description: 'Clear beef soup with marrow and vegetables', image: 'https://picsum.photos/seed/bulalo-soup/200/200', stock: 50 },

  // Salads
  { id: 'salad-1', name: 'Ensaladang Labanos at Ube', price: 240, category: 'Salads', description: 'Radish, purple yam ribbons, salted egg, ampayang', image: 'https://picsum.photos/seed/labanos/200/200', stock: 50 },
  { id: 'salad-2', name: 'Sagada Garden Salad', price: 220, category: 'Salads', description: 'Fresh local greens, cherry tomatoes, sun-dried tomato vinaigrette', image: 'https://picsum.photos/seed/sagada-salad/200/200', stock: 50 },
  { id: 'salad-3', name: 'Warm Potato & Etag Salad', price: 280, category: 'Salads', description: 'Boiled potatoes, smoked pork, red onion, cilantro', image: 'https://picsum.photos/seed/potato-salad/200/200', stock: 50 },

  // Seafood
  { id: 'seafood-1', name: 'Inasal na Ayungin', price: 320, category: 'Seafood', description: 'Grilled silver perch in banana leaf', image: 'https://picsum.photos/seed/ayungin/200/200', stock: 50 },
  { id: 'seafood-2', name: 'Paksiw na Dalag', price: 350, category: 'Seafood', description: 'Mudfish stewed in vinegar, ginger, and peppers', image: 'https://picsum.photos/seed/dalag/200/200', stock: 50 },

  // Poultry
  { id: 'poultry-1', name: 'Pinikpikan', price: 380, category: 'Poultry', description: 'Traditional Cordillera ritual chicken dish with etag', image: 'https://picsum.photos/seed/pinikpikan/200/200', stock: 50 },
  { id: 'poultry-2', name: 'Chicken Inasal', price: 320, category: 'Poultry', description: 'Grilled chicken marinated in lemongrass, calamansi, and annatto', image: 'https://picsum.photos/seed/inasal/200/200', stock: 50 },
  { id: 'poultry-3', name: 'Adobong Manok sa Dilaw', price: 280, category: 'Poultry', description: 'Chicken adobo with turmeric and mountain pepper', image: 'https://picsum.photos/seed/adobo-manok/200/200', stock: 50 },

  // Pork
  { id: 'pork-1', name: 'Pork Adobo sa Dilaw', price: 360, category: 'Pork', description: 'Slow-cooked pork belly with turmeric', image: 'https://picsum.photos/seed/pork-adobo/200/200', stock: 50 },
  { id: 'pork-2', name: 'Crispy Bagnet', price: 480, category: 'Pork', description: 'Deep-fried pork belly with KBL dip and steamed vegetables', image: 'https://picsum.photos/seed/bagnet/200/200', stock: 50 },
  { id: 'pork-3', name: 'Lechon Kawali', price: 420, category: 'Pork', description: 'Crispy boiled then deep-fried pork belly', image: 'https://picsum.photos/seed/lechon-kawali/200/200', stock: 50 },

  // Beef & Specialty
  { id: 'beef-1', name: 'Beef Kaldereta', price: 420, category: 'Beef & Specialty', description: 'Beef stew in tomato sauce with liver spread and cheese', image: 'https://picsum.photos/seed/kaldereta/200/200', stock: 50 },
  { id: 'beef-2', name: 'Bulalo', price: 550, category: 'Beef & Specialty', description: 'Beef shank and marrow in a clear broth', image: 'https://picsum.photos/seed/bulalo/200/200', stock: 50 },

  // Rice & Noodles
  { id: 'rice-1', name: 'Heirloom Purple Rice (Pirurutong)', price: 150, category: 'Rice & Noodles', description: 'Steamed', image: 'https://picsum.photos/seed/purple-rice/200/200', stock: 50 },
  { id: 'rice-2', name: 'Etag Fried Rice', price: 220, category: 'Rice & Noodles', description: 'Fried rice with mountain smoked pork and garlic', image: 'https://picsum.photos/seed/etag-rice/200/200', stock: 50 },

  // Desserts
  { id: 'dessert-1', name: 'Biko', price: 150, category: 'Desserts', description: 'Sticky rice cake with coconut caramel topping (latik)', image: 'https://picsum.photos/seed/biko/200/200', stock: 50 },
  { id: 'dessert-2', name: 'Sundot Kulangot', price: 120, category: 'Desserts', description: 'Sticky rice and coconut candy in bamboo', image: 'https://picsum.photos/seed/sundot/200/200', stock: 50 },

  // Beverages
  { id: 'bev-1', name: 'Sagada/Benguet Brewed Coffee (Hot)', price: 120, category: 'Beverages', description: 'Hot brewed coffee', image: 'https://picsum.photos/seed/coffee-hot/200/200', stock: 50 },
  { id: 'bev-2', name: 'Sagada/Benguet Brewed Coffee (Cold)', price: 150, category: 'Beverages', description: 'Cold brewed coffee', image: 'https://picsum.photos/seed/coffee-iced/200/200', stock: 50 },
  { id: 'bev-3', name: 'Salabat (Hot)', price: 100, category: 'Beverages', description: 'Hot ginger tea', image: 'https://picsum.photos/seed/salabat-hot/200/200', stock: 50 },
  { id: 'bev-4', name: 'Salabat (Cold)', price: 130, category: 'Beverages', description: 'Cold ginger tea', image: 'https://picsum.photos/seed/salabat-iced/200/200', stock: 50 },
];

export const INITIAL_TABLES: Table[] = [
  { id: 't1', number: 1, seats: 4, occupiedSeats: 2, status: 'Reserved' },
  { id: 't2', number: 2, seats: 4, occupiedSeats: 2, status: 'Reserved' },
  { id: 't3', number: 3, seats: 4, occupiedSeats: 4, status: 'Occupied' },
  { id: 't4', number: 4, seats: 4, occupiedSeats: 3, status: 'Reserved' },
  { id: 't5', number: 5, seats: 4, occupiedSeats: 4, status: 'Occupied' },
  { id: 't7', number: 7, seats: 8, occupiedSeats: 0, status: 'Empty' },
  { id: 't8', number: 8, seats: 8, occupiedSeats: 0, status: 'Empty' },
  { id: 't9', number: 9, seats: 12, occupiedSeats: 0, status: 'Empty' },
  { id: 't10', number: 10, seats: 12, occupiedSeats: 0, status: 'Empty' },
  { id: 't15', number: 15, seats: 6, occupiedSeats: 5, status: 'Occupied' },
  { id: 't12', number: 12, seats: 8, occupiedSeats: 0, status: 'Empty' },
  { id: 't17', number: 17, seats: 6, occupiedSeats: 1, status: 'Reserved' },
];

