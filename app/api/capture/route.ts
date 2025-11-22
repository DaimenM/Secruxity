import { NextRequest, NextResponse } from 'next/server';
import { writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { existsSync } from 'fs';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const imageData = formData.get('image') as string;
    
    if (!imageData) {
      return NextResponse.json({ error: 'No image data provided' }, { status: 400 });
    }

    // Extract base64 data (remove data:image/png;base64, prefix if present)
    const base64Data = imageData.includes(',') 
      ? imageData.split(',')[1] 
      : imageData;
    
    // Create timestamp for filename
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `capture-${timestamp}.png`;
    
    // Get the project root directory
    const projectRoot = process.cwd();
    const capturesDir = join(projectRoot, 'captures');
    
    // Ensure captures directory exists
    if (!existsSync(capturesDir)) {
      await mkdir(capturesDir, { recursive: true });
    }
    
    const filePath = join(capturesDir, filename);
    
    // Convert base64 to buffer and save
    const buffer = Buffer.from(base64Data, 'base64');
    await writeFile(filePath, buffer);
    
    return NextResponse.json({ 
      success: true, 
      filename,
      path: filePath 
    });
  } catch (error) {
    console.error('Error saving capture:', error);
    return NextResponse.json(
      { error: 'Failed to save capture' }, 
      { status: 500 }
    );
  }
}

