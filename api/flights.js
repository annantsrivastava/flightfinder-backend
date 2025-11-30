// api/flights.js - Vercel Serverless Function
// This handles Amadeus API calls and bypasses CORS

const fetch = require('node-fetch');

// Amadeus credentials
const AMADEUS_API_KEY = 'X6fL8Tz0xgGl94rQZwf0YFTmNg9SPCFH';
const AMADEUS_API_SECRET = 'We0dz7ADS37xLBMl';
const AMADEUS_AUTH_URL = 'https://test.api.amadeus.com/v1/security/oauth2/token';
const AMADEUS_FLIGHT_URL = 'https://test.api.amadeus.com/v2/shopping/flight-offers';

let cachedToken = null;
let tokenExpiry = null;

// Get Amadeus access token (with caching)
async function getAmadeusToken() {
  // Return cached token if still valid
  if (cachedToken && tokenExpiry && Date.now() < tokenExpiry) {
    return cachedToken;
  }

  try {
    const response = await fetch(AMADEUS_AUTH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: `grant_type=client_credentials&client_id=${AMADEUS_API_KEY}&client_secret=${AMADEUS_API_SECRET}`
    });

    const data = await response.json();

    if (data.access_token) {
      cachedToken = data.access_token;
      // Token expires in 30 minutes, cache for 25 minutes to be safe
      tokenExpiry = Date.now() + (25 * 60 * 1000);
      return data.access_token;
    }

    throw new Error('Failed to get access token');
  } catch (error) {
    console.error('Amadeus auth error:', error);
    throw error;
  }
}

// Main serverless function handler
module.exports = async (req, res) => {
  // Enable CORS for your frontend
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Handle preflight request
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only allow GET requests
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // Extract search parameters from query
    const { origin, destination, date, adults = '1' } = req.query;

    // Validate required parameters
    if (!origin || !destination || !date) {
      return res.status(400).json({ 
        error: 'Missing required parameters: origin, destination, date' 
      });
    }

    // Get access token
    const token = await getAmadeusToken();

    // Build Amadeus API request
    const params = new URLSearchParams({
      originLocationCode: origin.toUpperCase(),
      destinationLocationCode: destination.toUpperCase(),
      departureDate: date,
      adults: adults,
      max: 10,
      currencyCode: 'USD'
    });

    // Call Amadeus API
    const flightResponse = await fetch(`${AMADEUS_FLIGHT_URL}?${params}`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    const flightData = await flightResponse.json();

    // Check for Amadeus errors
    if (flightData.errors) {
      return res.status(400).json({
        error: 'Amadeus API error',
        details: flightData.errors
      });
    }

    // Return successful response
    return res.status(200).json({
      success: true,
      data: flightData.data || [],
      meta: flightData.meta || {},
      dictionaries: flightData.dictionaries || {}
    });

  } catch (error) {
    console.error('Error:', error);
    return res.status(500).json({
      error: 'Internal server error',
      message: error.message
    });
  }
};