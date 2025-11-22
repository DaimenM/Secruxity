// Test script to verify Gemini API works
const fs = require('fs');
const path = require('path');

// Use dynamic import for ES module
let GoogleGenerativeAI;

// Load environment variables
require('dotenv').config({ path: '.env.local' });

async function testGemini() {
  // Dynamic import for ES module
  const module = await import('@google/generative-ai');
  GoogleGenerativeAI = module.GoogleGenerativeAI;

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    console.error('❌ GEMINI_API_KEY not found in .env.local');
    process.exit(1);
  }

  console.log('✅ API Key found:', apiKey.substring(0, 20) + '...');

  // Check if there's an image to test with
  const geminiCapturesDir = path.join(__dirname, 'gemini-captures');
  const images = fs.readdirSync(geminiCapturesDir).filter(f => f.endsWith('.png'));

  if (images.length === 0) {
    console.error('❌ No images found in gemini-captures/');
    process.exit(1);
  }

  const testImagePath = path.join(geminiCapturesDir, images[0]);
  console.log('📸 Testing with image:', images[0]);

  // Read image and convert to base64
  const imageBuffer = fs.readFileSync(testImagePath);
  const base64Data = imageBuffer.toString('base64');

  // Initialize Gemini
  console.log('🔍 Initializing Gemini API...');
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: 'gemini-pro' });

  // Convert image to format Gemini expects
  const imagePart = {
    inlineData: {
      data: base64Data,
      mimeType: 'image/png',
    },
  };

  // Call Gemini API
  console.log('🤖 Calling Gemini API to analyze image...');
  const prompt = 'Analyze this image and provide a detailed summary. Describe the main subject, key objects, people, activities, setting, and any notable details. Be comprehensive but concise.';

  try {
    const result = await model.generateContent([prompt, imagePart]);
    const response = await result.response;
    const summary = response.text().trim();
    console.log('✅ Gemini analysis complete!');
    console.log('📝 Summary:', summary);
    console.log('Summary length:', summary.length, 'characters');

    // Test writing to summary file
    const summaryPath = path.join(__dirname, 'gemini-summary.txt');
    const timestamp = new Date().toISOString();
    const summaryLine = `${timestamp} - ${summary}\n\n`;
    
    console.log('📝 Writing summary to:', summaryPath);
    fs.appendFileSync(summaryPath, summaryLine, 'utf-8');
    console.log('✅ Summary written successfully to gemini-summary.txt');
    
    // Verify file was written
    const fileContent = fs.readFileSync(summaryPath, 'utf-8');
    console.log('✅ Verified: File contains', fileContent.length, 'characters');
    console.log('✅ Test completed successfully!');
  } catch (error) {
    console.error('❌ Error:', error.message);
    if (error.stack) {
      console.error('Stack:', error.stack);
    }
    process.exit(1);
  }
}

testGemini();

