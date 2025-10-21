// overpass.js
import axios from 'axios';

async function fetchCoffeeShopsWithOverpass() {
  try {
    const overpassUrl = 'https://overpass-api.de/api/interpreter';
    const query = `
      [out:json][timeout:30];
      area[name="Delhi"]->.searchArea;
      (
        node["amenity"="cafe"](area.searchArea);
        node["shop"="coffee"](area.searchArea);
        way["amenity"="cafe"](area.searchArea);
        way["shop"="coffee"](area.searchArea);
      );
      out body;
      >;
      out skel qt;
    `;

    console.log('Sending request to Overpass API...');
    const response = await axios.post(overpassUrl, { data: query }, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: 30000,
    });

    const elements = response.data.elements || [];
    console.log(`Total results received: ${elements.length}`);
    if (elements.length > 0) {
      console.log('Coffee shops found:');
      elements.slice(0, 50).forEach((shop, index) => {
        const name = shop.tags?.name || 'Unnamed Coffee Shop';
        const phone = shop.tags?.['contact:phone'] || shop.tags?.phone || 'Phone number not available';
        console.log(`${index + 1}. ${name}`);
        console.log(`   Lat: ${shop.lat || 'N/A'}, Lon: ${shop.lon || 'N/A'}`);
        console.log(`   Phone: ${phone}`);
        console.log('---');
      });
    } else {
      console.log('No coffee shops found.');
    }
  } catch (error) {
    console.error('Error fetching Overpass data:', {
      message: error.message,
      code: error.code,
    });
    console.error('Troubleshooting: Check network, server status, or query syntax.');
  }
}

fetchCoffeeShopsWithOverpass();