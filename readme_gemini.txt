Purpose

gemini (text): accepts a text prompt and returns generated text.
gemini-capture (image): accepts an image, saves it, sends image+prompt to Gemini, and appends a summary to disk.
Input / payload

gemini: JSON body with prompt/messages.
gemini-capture: multipart/form-data with field "image" (data URL or base64); route strips prefix, converts to Buffer, and writes a .png.
API request shape

gemini: text-only payload to the model.
gemini-capture: contents.parts with one text part (prompt) and one inline_data part (mime_type + base64 image).