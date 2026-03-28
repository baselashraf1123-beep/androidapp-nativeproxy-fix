import { TextRecognition } from '@react-native-ml-kit/text-recognition';

class OCRService {
  async recognizeText(imageUri) {
    try {
      const result = await TextRecognition.recognize(imageUri);
      return this.parseResult(result.text);
    } catch (error) {
      console.error('OCR Process Error:', error);
      throw error;
    }
  }

  parseResult(text) {
    // Advanced parsing logic for label structure
    const cleaned = text.replace(/\n/g, ' ');
    
    // Pattern extraction using RegEx for Item No, Color, Quantity
    const itemNoMatch = cleaned.match(/Item\s*No[:\s]*([a-zA-Z0-9.\-_]+)/i) || 
                       cleaned.match(/SKU[:\s]*([a-zA-Z0-9.\-_]+)/i) ||
                       cleaned.match(/([a-zA-Z0-9.\-_]{5,15})/);

    const colorNoMatch = cleaned.match(/Color[:\s]*([0-9]+)/i) || 
                        cleaned.match(/([0-9]{1,4})/);

    const quantityMatch = cleaned.match(/Length[:\s]*([0-9.]+)/i) || 
                         cleaned.match(/MTR[:\s]*([0-9.]+)/i) ||
                         cleaned.match(/([0-9]+\.[0-9]+)/);

    return {
      itemNo: itemNoMatch ? itemNoMatch[1] : '',
      colorNo: colorNoMatch ? colorNoMatch[1] : '',
      quantity: quantityMatch ? quantityMatch[1] : ''
    };
  }
}

export default new OCRService();
