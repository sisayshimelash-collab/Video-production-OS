#!/usr/bin/env node

'use strict';

/**
 * Generate Sample Charts
 * 
 * Creates example charts and saves them to disk so you can view them
 */

const path = require('path');
const fs = require('fs');
const logger = require('../src/lib/logger');
const quickchartProvider = require('../src/services/resource/providers/quickchart.provider');

const log = logger.child({ script: 'generate-sample-charts' });

async function generateSampleCharts() {
  console.log('\n╔═══════════════════════════════════════════════════════════╗');
  console.log('║         QuickChart Sample Chart Generator                 ║');
  console.log('╚═══════════════════════════════════════════════════════════╝\n');

  // Create output directory
  const outputDir = path.join(__dirname, '..', 'sample-charts');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  console.log(`📁 Output directory: ${outputDir}\n`);
  console.log('═══════════════════════════════════════════════════════════\n');

  try {
    // Chart 1: Bitcoin Price Comparison
    console.log('📊 Chart 1: Bitcoin Price (Bar Chart)');
    const bitcoinChart = {
      type: 'bar',
      data: {
        labels: ['2022', '2024'],
        datasets: [{
          label: 'Price (USD)',
          data: [35000, 69000],
          backgroundColor: ['#FF6B6B', '#4ECDC4'],
          borderColor: ['#FF5252', '#3DB8B3'],
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        plugins: {
          title: {
            display: true,
            text: 'Bitcoin Price Growth',
            color: '#ffffff',
            font: { size: 20, weight: 'bold' }
          },
          legend: {
            display: true,
            labels: { color: '#ffffff' }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { color: '#aaaaaa' },
            grid: { color: '#333333' }
          },
          x: {
            ticks: { color: '#aaaaaa' }
          }
        }
      }
    };

    const bitcoinPath = path.join(outputDir, '1-bitcoin-price.png');
    const bitcoinBuffer = await quickchartProvider.generateChart(bitcoinChart, {
      jobId: 'sample-bitcoin',
      theme: 'dark',
      width: 1280,
      height: 720,
      outputPath: bitcoinPath,
      log
    });

    if (bitcoinBuffer) {
      console.log(`✅ Generated: ${bitcoinPath}`);
      console.log(`   Size: ${(bitcoinBuffer.length / 1024).toFixed(1)}KB`);
      console.log(`   Type: Bar chart comparing 2022 ($35k) vs 2024 ($69k)\n`);
    }

    // Chart 2: Revenue Trend
    console.log('📊 Chart 2: Revenue Growth (Line Chart)');
    const revenueChart = {
      type: 'line',
      data: {
        labels: ['Year 0', 'Year 3', 'Year 6', 'Year 10'],
        datasets: [{
          label: 'Revenue ($M)',
          data: [0, 0.5, 2, 5],
          borderColor: '#FF6B6B',
          backgroundColor: 'rgba(255, 107, 107, 0.1)',
          borderWidth: 3,
          fill: true,
          tension: 0.4,
          pointBackgroundColor: '#FF6B6B',
          pointBorderColor: '#ffffff',
          pointBorderWidth: 2,
          pointRadius: 6,
          pointHoverRadius: 8
        }]
      },
      options: {
        responsive: true,
        plugins: {
          title: {
            display: true,
            text: 'Company Revenue Growth Over 10 Years',
            color: '#ffffff',
            font: { size: 20, weight: 'bold' }
          },
          legend: {
            display: true,
            labels: { color: '#ffffff' }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { color: '#aaaaaa' },
            grid: { color: '#333333' },
            title: {
              display: true,
              text: 'Revenue in Millions',
              color: '#ffffff'
            }
          },
          x: {
            ticks: { color: '#aaaaaa' },
            title: {
              display: true,
              text: 'Timeline',
              color: '#ffffff'
            }
          }
        }
      }
    };

    const revenuePath = path.join(outputDir, '2-revenue-trend.png');
    const revenueBuffer = await quickchartProvider.generateChart(revenueChart, {
      jobId: 'sample-revenue',
      theme: 'dark',
      width: 1280,
      height: 720,
      outputPath: revenuePath,
      log
    });

    if (revenueBuffer) {
      console.log(`✅ Generated: ${revenuePath}`);
      console.log(`   Size: ${(revenueBuffer.length / 1024).toFixed(1)}KB`);
      console.log(`   Type: Line chart showing revenue trend over time\n`);
    }

    // Chart 3: Brain Energy Distribution
    console.log('📊 Chart 3: Brain Energy Distribution (Pie Chart)');
    const brainChart = {
      type: 'pie',
      data: {
        labels: ['Prefrontal Cortex', 'Other Brain Regions'],
        datasets: [{
          data: [20, 80],
          backgroundColor: ['#FF6B6B', '#4ECDC4'],
          borderColor: '#1a1a2e',
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        plugins: {
          title: {
            display: true,
            text: 'Brain Energy Distribution',
            color: '#ffffff',
            font: { size: 20, weight: 'bold' }
          },
          legend: {
            display: true,
            position: 'right',
            labels: { color: '#ffffff', padding: 20 }
          }
        }
      }
    };

    const brainPath = path.join(outputDir, '3-brain-energy.png');
    const brainBuffer = await quickchartProvider.generateChart(brainChart, {
      jobId: 'sample-brain',
      theme: 'dark',
      width: 1280,
      height: 720,
      outputPath: brainPath,
      log
    });

    if (brainBuffer) {
      console.log(`✅ Generated: ${brainPath}`);
      console.log(`   Size: ${(brainBuffer.length / 1024).toFixed(1)}KB`);
      console.log(`   Type: Pie chart showing brain energy split (20% vs 80%)\n`);
    }

    // Chart 4: Brain Plasticity by Age
    console.log('📊 Chart 4: Brain Plasticity by Age (Bar Chart)');
    const plasticityChart = {
      type: 'bar',
      data: {
        labels: ['Infants', 'Children', 'Adults', 'Elderly'],
        datasets: [{
          label: 'Plasticity %',
          data: [90, 70, 30, 15],
          backgroundColor: ['#4ECDC4', '#45B9B0', '#3DA69C', '#359288'],
          borderColor: ['#3DB8B3', '#359288', '#2E8F7D', '#277672'],
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        plugins: {
          title: {
            display: true,
            text: 'Brain Plasticity Decreases with Age',
            color: '#ffffff',
            font: { size: 20, weight: 'bold' }
          },
          legend: {
            display: true,
            labels: { color: '#ffffff' }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            ticks: { color: '#aaaaaa' },
            grid: { color: '#333333' },
            title: {
              display: true,
              text: 'Plasticity Level (%)',
              color: '#ffffff'
            }
          },
          x: {
            ticks: { color: '#aaaaaa' }
          }
        }
      }
    };

    const plasticityPath = path.join(outputDir, '4-brain-plasticity.png');
    const plasticityBuffer = await quickchartProvider.generateChart(plasticityChart, {
      jobId: 'sample-plasticity',
      theme: 'dark',
      width: 1280,
      height: 720,
      outputPath: plasticityPath,
      log
    });

    if (plasticityBuffer) {
      console.log(`✅ Generated: ${plasticityPath}`);
      console.log(`   Size: ${(plasticityBuffer.length / 1024).toFixed(1)}KB`);
      console.log(`   Type: Bar chart showing plasticity decline by age\n`);
    }

    console.log('═══════════════════════════════════════════════════════════');
    console.log('✅ All sample charts generated successfully!\n');
    console.log('📁 View your charts:');
    console.log(`   Open this folder in your file explorer:`);
    console.log(`   ${outputDir}\n`);
    console.log('💡 These are examples of what will be generated when you:');
    console.log('   1. Create a video with Decision Principles or Deep Wiring niche');
    console.log('   2. Write scripts with statistics');
    console.log('   3. Generate the video\n');
    console.log('═══════════════════════════════════════════════════════════\n');

  } catch (err) {
    console.error('❌ Error generating charts:', err.message);
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  generateSampleCharts()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Fatal error:', err);
      process.exit(1);
    });
}

module.exports = { generateSampleCharts };
