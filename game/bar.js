'use strict';
// Barens meny. Priset är antal minsta insatser, så att det känns lika mycket på alla nivåer.
// kick = hur yr man blir. Vatten och espresso gör tvärtom.
const MENU = [
  { id: 'water', name: 'Sparkling water', price: 0, kick: -1 },
  { id: 'espresso', name: 'Espresso', price: 1, kick: -2 },
  { id: 'beer', name: 'Cold beer', price: 2, kick: 1 },
  { id: 'whiskey', name: 'Whiskey', price: 4, kick: 2 },
  { id: 'martini', name: 'Dry martini', price: 5, kick: 2 },
  { id: 'champagne', name: 'Champagne', price: 10, kick: 1 },
];
const LIMIT = 6; // sedan säger bartendern stopp
module.exports = { MENU, LIMIT };
