// Simple test to verify Gemini API connection
require('dotenv').config({ path: '.env.local' });

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.error('❌ GEMINI_API_KEY not found in .env.local');
  process.exit(1);
}

console.log('✅ API Key found:', apiKey.substring(0, 20) + '...');
console.log('🔍 Testing Gemini API connection...\n');

const testQuestion = "Hi! What's the tallest mountain in the world?";

// Use available models from the API
const apiVersions = ['v1beta'];
const models = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.5-pro-preview-06-05'
];

async function testModel(modelName, apiVersion = 'v1beta') {
  console.log(`🔍 Trying ${apiVersion} model: ${modelName}...`);
  const geminiUrl = `https://generativelanguage.googleapis.com/${apiVersion}/models/${modelName}:generateContent?key=${apiKey}`;
  
  try {
    const response = await fetch(geminiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: testQuestion,
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      const errorJson = JSON.parse(errorText);
      return { success: false, error: errorJson.error?.message || errorText, status: response.status };
    }

    const data = await response.json();
    const answer = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return { success: true, answer, modelName };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

async function testAllModels() {
  for (const apiVersion of apiVersions) {
    for (const model of models) {
      const result = await testModel(model, apiVersion);
      if (result.success) {
        console.log(`\n✅ SUCCESS! ${apiVersion} model ${result.modelName} works!`);
        console.log('\n📝 Question:', testQuestion);
        console.log('🤖 Answer:', result.answer);
        console.log('\n✅ Connection test successful!');
        return;
      } else {
        console.log(`   Status: ${result.status}, Error: ${result.error}`);
      }
    }
  }
  console.log('\n❌ None of the models worked. The API key might be invalid or expired.');
  console.log('Please verify your API key at: https://aistudio.google.com/app/apikey');
}

testAllModels();
