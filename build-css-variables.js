/**
 * Design Tokens to CSS Variables Converter
 * 
 * This script parses a JSON file containing design tokens (e.g., from Figma Tokens)
 * and generates a CSS file with native CSS custom properties (variables).
 * 
 * Features:
 * - Flattens nested token objects into dash-cased CSS variable names.
 * - Resolves aliases/references (e.g., {category.token}) to CSS var() functions.
 * - Distinguishes between foundational "primitive colors" and applied "color roles".
 * - Converts specific token types (dimensions, shadows) into valid CSS values.
 */

const fs = require('fs');
const path = require('path');

// ============================================================================
// Configuration
// ============================================================================

const TOKENS_FILE = path.join(__dirname, 'design-tokens.tokens.json');
const OUTPUT_FILE = path.join(__dirname, 'variables.css');

// ============================================================================
// Core Logic
// ============================================================================

/**
 * Creates a valid CSS variable name from a token's path.
 * Example: ['primitive colors', 'primary color palette', 'primary50'] 
 *       => '--primitive-colors-primary-color-palette-primary50'
 * 
 * @param {string[]} pathArray - Array of keys representing the path to the token
 * @returns {string} The formatted CSS variable name
 */
function createVarName(pathArray) {
  return '--' + pathArray.map(k => k.toLowerCase().replace(/[\s_]+/g, '-')).join('-');
}

/**
 * Resolves a token reference to a CSS var() statement.
 * Example: '{primitive colors.primary key color}' 
 *       => 'var(--primitive-colors-primary-key-color)'
 * 
 * @param {any} value - The token value to check
 * @returns {string|null} The CSS var() string if it's a reference, else null
 */
function resolveReference(value) {
  if (typeof value === 'string' && value.startsWith('{') && value.endsWith('}')) {
    // Extract the path inside the braces and split by dot notation
    const refPath = value.slice(1, -1).split('.');
    return `var(${createVarName(refPath)})`;
  }
  return null;
}

/**
 * Processes a token's value based on its type and converts it to a valid CSS value.
 * 
 * @param {object} token - The token object containing type and value
 * @param {string[]} path - The token path for detecting typography tokens
 * @returns {string|number} The processed CSS-ready value
 */
function processTokenValue(token, path = []) {
  // First, check if the value is an alias referencing another token
  const ref = resolveReference(token.value);
  if (ref) return ref;

  switch (token.type) {
    case 'color':
      return token.value;
      
    case 'dimension': {
      // Detect typography-related tokens and use rem instead of px
      const pathStr = path.join(' ').toLowerCase();
      const isTypography = pathStr.includes('fontsize') || 
                           pathStr.includes('lineheight') || 
                           pathStr.includes('letterspacing') || 
                           pathStr.includes('paragraphindent') || 
                           pathStr.includes('paragraphspacing');
      if (isTypography && typeof token.value === 'number') {
        return `${token.value / 16}rem`;
      }
      return typeof token.value === 'number' ? `${token.value}px` : token.value;
    }
      
    case 'number':
      return token.value;
      
    case 'string':
      // Wrap strings containing spaces (like font families) in quotes
      if (typeof token.value === 'string' && token.value.includes(' ')) {
        return `'${token.value}'`;
      }
      return token.value;
      
    case 'custom-shadow':
      // Combine shadow object properties into a valid CSS box-shadow string
      if (typeof token.value === 'object') {
        const { offsetX, offsetY, radius, spread, color } = token.value;
        return `${offsetX}px ${offsetY}px ${radius}px ${spread}px ${color}`;
      }
      return token.value;
      
    default:
      return token.value;
  }
}

/**
 * Checks if a given object is an actual design token (contains a 'value' property).
 */
function isToken(obj) {
  return obj && typeof obj === 'object' && 'value' in obj;
}

/**
 * Recursively traverses the raw token JSON and extracts a flattened array of tokens.
 * 
 * @param {object} obj - The current JSON node
 * @param {string[]} currentPath - The path accumulated so far
 * @param {object[]} result - The flattened array being built
 * @returns {object[]} The complete flattened token array
 */
function flattenTokens(obj, currentPath = [], result = []) {
  if (isToken(obj)) {
    result.push({
      path: currentPath,
      name: createVarName(currentPath),
      value: processTokenValue(obj, currentPath)
    });
  } else if (typeof obj === 'object' && obj !== null) {
    for (const [key, value] of Object.entries(obj)) {
      flattenTokens(value, [...currentPath, key], result);
    }
  }
  return result;
}

// ============================================================================
// Execution
// ============================================================================

try {
  // 1. Read and Parse JSON
  console.log(`Reading tokens from ${TOKENS_FILE}...`);
  const rawData = fs.readFileSync(TOKENS_FILE, 'utf8');
  const tokens = JSON.parse(rawData);

  // 2. Flatten into a list of tokens
  const allTokens = flattenTokens(tokens);

  // 3. Group tokens by their top-level category for organized output
  const groupedTokens = {};
  allTokens.forEach(token => {
    const topLevelCategory = token.path[0];
    if (!groupedTokens[topLevelCategory]) {
      groupedTokens[topLevelCategory] = [];
    }
    groupedTokens[topLevelCategory].push(token);
  });

  // 4. Generate the CSS string
  let cssContent = `/**
 * Design System Variables
 * Auto-generated from design tokens. Do not edit directly.
 */

:root {\n`;

  /**
   * Helper function to append a group of variables to the CSS string with comments.
   */
  function writeGroup(title, description, tokenList) {
    if (!tokenList || tokenList.length === 0) return '';
    
    let str = `\n  /* ==========================================\n`;
    str += `     ${title}\n`;
    if (description) {
      str += `     ${description}\n`;
    }
    str += `     ========================================== */\n\n`;
    
    tokenList.forEach(t => {
      str += `  ${t.name}: ${t.value};\n`;
    });
    
    return str;
  }

  // Define the output order and attach documentation to specific sections
  cssContent += writeGroup(
    'Primitive Colors',
    'FOUNDATIONS: Base color palette. Do NOT apply these directly to UI elements.\n     Use Color Roles instead to ensure theming consistency.',
    groupedTokens['primitive colors']
  );

  cssContent += writeGroup(
    'Color Roles',
    'UI COLORS: Semantic colors. Apply these directly to components and UI elements.',
    groupedTokens['color roles']
  );

  cssContent += writeGroup(
    'Spacing Collection',
    'LAYOUT: Standardized spacing units for margins, padding, and gaps.',
    groupedTokens['spacing collection']
  );

  cssContent += writeGroup(
    'Typography',
    'TEXT: Font families, sizes, line heights, and weights.',
    groupedTokens['typography']
  );

  cssContent += writeGroup(
    'Effects',
    'ELEVATION: Box shadows, drop shadows, and visual depth.',
    groupedTokens['effect']
  );

  // Handle any other root categories that might be added to the tokens file later
  const explicitlyHandled = ['primitive colors', 'color roles', 'spacing collection', 'typography', 'effect'];
  for (const [category, tokenList] of Object.entries(groupedTokens)) {
    if (!explicitlyHandled.includes(category)) {
      const title = category.charAt(0).toUpperCase() + category.slice(1);
      cssContent += writeGroup(title, '', tokenList);
    }
  }

  // Close the :root block
  cssContent += `}\n`;

  // 5. Write out the CSS file
  fs.writeFileSync(OUTPUT_FILE, cssContent, 'utf8');
  console.log(`✅ Successfully generated CSS variables at ${OUTPUT_FILE}`);
  console.log(`Generated ${allTokens.length} total variables.`);

} catch (error) {
  console.error("❌ Error processing design tokens:", error.message);
}
