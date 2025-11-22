import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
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

    // Extract base64 data (remove data:image/png;base64, prefix if present)
    const base64Data = imageData.includes(',') 
      ? imageData.split(',')[1] 
      : imageData;
    
    // Create timestamp for filename
    const timestamp = new Date();
    const timestampStr = timestamp.toISOString().replace(/[:.]/g, '-');
    const filename = `capture-${timestampStr}.png`;
    
    // Get the project root directory
    const projectRoot = process.cwd();
    const capturedDir = join(projectRoot, 'captured');
    
    // Ensure captured directory exists
    if (!existsSync(capturedDir)) {
      await mkdir(capturedDir, { recursive: true });
    }
    
    const filePath = join(capturedDir, filename);
    
    // Convert base64 to buffer and save image
    const buffer = Buffer.from(base64Data, 'base64');
    await writeFile(filePath, buffer);

    // Initialize Gemini
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

    // Convert image to format Gemini expects
    const imagePart = {
      inlineData: {
        data: base64Data,
        mimeType: 'image/png',
      },
    };

    // Call Gemini API to describe the image
    const prompt = 'Describe this image in one concise sentence. Focus on the main subject, key objects, and overall scene.';
    const result = await model.generateContent([prompt, imagePart]);
    const response = await result.response;
    const description = response.text().trim();

    // Format timestamp for summary
    const summaryTimestamp = timestamp.toISOString();
    const summaryLine = `${summaryTimestamp} - ${description}\n`;

    // Append to summary.txt
    const summaryPath = join(capturedDir, 'summary.txt');
    await appendFile(summaryPath, summaryLine, 'utf-8');

    return NextResponse.json({ 
      success: true, 
      filename,
      path: filePath,
      description,
      timestamp: summaryTimestamp
    });
  } catch (error) {
    console.error('Error processing with Gemini:', error);
    return NextResponse.json(
      { error: 'Failed to process image with Gemini', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

