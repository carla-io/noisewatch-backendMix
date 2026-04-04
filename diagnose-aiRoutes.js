// diagnose-aiRoutes.js
console.log('🔍 Diagnosing aiRoutes.js issues...\n');

// Test 1: Check if we can load the module
console.log('1. Testing module loading...');
try {
    const aiRoutes = require('./routes/aiRoutes');
    console.log('✅ aiRoutes.js loads successfully');
    
    // Test 2: Check if it exports a router
    console.log('\n2. Checking exports...');
    if (typeof aiRoutes === 'function') {
        console.log('✅ Exports a function (router)');
    } else {
        console.log('❌ Does not export a router function');
        console.log('Type:', typeof aiRoutes);
    }
    
    // Test 3: Try to use it
    console.log('\n3. Testing router usage...');
    const express = require('express');
    const app = express();
    
    // This should work if aiRoutes is a valid router
    try {
        app.use('/test', aiRoutes);
        console.log('✅ Router can be mounted');
    } catch (error) {
        console.log('❌ Cannot mount router:', error.message);
    }
    
} catch (error) {
    console.log('❌ Failed to load aiRoutes.js:', error.message);
    console.log('Stack trace:', error.stack);
}

// Test 4: Check dependencies
console.log('\n4. Checking dependencies...');
const dependencies = ['axios', 'form-data', 'multer'];
dependencies.forEach(dep => {
    try {
        require(dep);
        console.log(`✅ ${dep} is available`);
    } catch (error) {
        console.log(`❌ ${dep} is missing:`, error.message);
    }
});

// Test 5: Check environment
console.log('\n5. Checking environment...');
console.log('AI_SERVICE_URL:', process.env.AI_SERVICE_URL || 'Not set');
console.log('NODE_ENV:', process.env.NODE_ENV || 'Not set');