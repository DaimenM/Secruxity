import { NextRequest, NextResponse } from 'next/server';
import { writeFile, appendFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { existsSync } from 'fs';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const imageData = formData.get('image') as string;
    
    if (!imageData) {
      return NextResponse.json({ error: 'No image data provided' }, { status: 400 });
    }

    // Check for Gemini API key
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY environment variable is not set' },
        { status: 500 }
      );
    }

    // Get device number from form data
    const deviceNumber = formData.get('deviceNumber') as string;
    const deviceNum = deviceNumber ? parseInt(deviceNumber, 10) : 1;
    
    // Ensure device number is between 1 and 4
    const validDeviceNum = Math.max(1, Math.min(4, deviceNum));
    
    // Extract base64 data (remove data:image/png;base64, prefix if present)
    const base64Data = imageData.includes(',') 
      ? imageData.split(',')[1] 
      : imageData;
    
    // Create timestamp for filename
    const timestamp = new Date();
    const timestampStr = timestamp.toISOString().replace(/[:.]/g, '-');
    const filename = `camera-${validDeviceNum}-capture-${timestampStr}.png`;
    
    // Get the project root directory
    const projectRoot = process.cwd();
    const deviceCapturesDir = join(projectRoot, `device${validDeviceNum}_captures`);
    
    // Ensure device captures directory exists
    if (!existsSync(deviceCapturesDir)) {
      await mkdir(deviceCapturesDir, { recursive: true });
    }
    
    const filePath = join(deviceCapturesDir, filename);
    
    // Convert base64 to buffer and save image
    const buffer = Buffer.from(base64Data, 'base64');
    await writeFile(filePath, buffer);
    console.log(`✅ Image saved to: ${filePath}`);

    // Call Gemini API using REST API (more reliable)
    console.log('🤖 Calling Gemini API to analyze image...');
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    
    const prompt = 'Analyze this image. Provide the following details: 1. The quantity of people in the image. 2. A description of what you see (keep it brief, one or two (at most) sentences 3). RETURN IT AS A JSON OBJECT, MAKE THE FIRST KEY peopleCount with a type integer, the second key summary with a type string. DO NOT RETURN ANYTHING THAT IS NOT A JSON OBJECT. DO NOT RETURN A NULL OR INVALID JSON OBJECT.';
    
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
                text: prompt,
              },
              {
                inline_data: {
                  mime_type: 'image/png',
                  data: base64Data,
                },
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Gemini API error:', response.status, errorText);
      throw new Error(`Gemini API error: ${response.status} - ${errorText}`);
    }

    const data = await response.json();
    const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 'No summary generated';
    console.log(`✅ Gemini analysis complete. Response length: ${responseText.length} characters`);

    // Parse JSON from response text
    let peopleCount: number = 0;
    let summary: string = 'No summary available';
    
    try {
      // Try to extract JSON from the response (it might be wrapped in markdown code blocks)
      let jsonText = responseText;
      
      // Remove markdown code blocks if present
      const jsonMatch = responseText.match(/```json\s*([\s\S]*?)\s*```/);
      if (jsonMatch) {
        jsonText = jsonMatch[1];
      } else {
        // Try to find JSON object directly
        const directJsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (directJsonMatch) {
          jsonText = directJsonMatch[0];
        }
      }
      
      const parsed = JSON.parse(jsonText);
      peopleCount = typeof parsed.peopleCount === 'number' ? parsed.peopleCount : 0;
      summary = typeof parsed.summary === 'string' ? parsed.summary : 'No summary available';
      
      console.log(`✅ Parsed JSON: peopleCount=${peopleCount}, summary length=${summary.length}`);
    } catch (parseError) {
      console.error('❌ Failed to parse JSON from Gemini response:', parseError);
      console.error('Response text:', responseText);
      // Fallback: try to extract just the summary if JSON parsing fails
      summary = responseText;
    }

    // Format timestamp for summary with device number
    const summaryTimestamp = timestamp.toISOString();
    const summaryLine = `[Device ${validDeviceNum}] ${summaryTimestamp} - ${JSON.stringify({ peopleCount, summary })}\n\n`;

    // Append to gemini-summary.txt in the root directory
    const summaryPath = join(projectRoot, 'gemini-summary.txt');
    console.log(`📝 Writing summary to: ${summaryPath} (Device ${validDeviceNum})`);
    console.log(`📝 Project root: ${projectRoot}`);
    
    // Create file if it doesn't exist, or append if it does
    try {
      await appendFile(summaryPath, summaryLine, 'utf-8');
      console.log(`✅ Summary written successfully to ${summaryPath} for Device ${validDeviceNum}`);
      
      // Verify file was written
      const fs = require('fs');
      if (fs.existsSync(summaryPath)) {
        const stats = fs.statSync(summaryPath);
        console.log(`✅ Verified: File exists with size ${stats.size} bytes`);
      } else {
        console.error(`❌ ERROR: File was not created at ${summaryPath}`);
      }
    } catch (writeError) {
      console.error(`❌ Error writing summary file:`, writeError);
      throw writeError;
    }

    return NextResponse.json({ 
      success: true, 
      filename,
      path: filePath,
      peopleCount,
      summary,
      timestamp: summaryTimestamp,
      deviceNumber: validDeviceNum
    });
  } catch (error) {
    console.error('❌ Error processing with Gemini:', error);
    if (error instanceof Error) {
      console.error('Error message:', error.message);
      console.error('Error stack:', error.stack);
    }
    return NextResponse.json(
      { error: 'Failed to process image with Gemini', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

