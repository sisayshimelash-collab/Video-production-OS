'use strict';

const axios = require('axios');
const path = require('path');
const fs = require('fs');
const logger = require('../../../lib/logger');

const QUICKCHART_ENDPOINT = 'https://quickchart.io/chart';

/**
 * QuickChart Provider
 * 
 * Generates data visualization charts using QuickChart.io API
 * - Converts Chart.js config to rendered PNG
 * - Supports bar, line, pie, radar, and all Chart.js chart types
 * - FREE tier: 1,000 renders/month, 60-120 req/min per IP
 * - No API key required
 * - Generated charts are public domain
 */

/**
 * Generate a chart from Chart.js configuration
 * 
 * @param {Object} chartConfig - Valid Chart.js configuration object
 * @param {Object} options - Generation options
 * @param {string} options.jobId - Job ID for logging
 * @param {string} options.theme - 'light' or 'dark' theme (affects background/colors)
 * @param {number} options.width - Chart width in pixels (default: 1280)
 * @param {number} options.height - Chart height in pixels (default: 720)
 * @param {string} options.outputPath - Where to save the PNG file
 * @param {Object} options.log - Logger instance
 * 
 * @returns {Promise<Buffer|null>} - PNG buffer on success, null on failure (never throws)
 */
async function generateChart(chartConfig, options = {}) {
  const {
    jobId = 'unknown',
    theme = 'dark',
    width = 1280,
    height = 720,
    outputPath = null,
    log = logger
  } = options;

  if (!chartConfig || typeof chartConfig !== 'object') {
    log.warn({ jobId, configType: typeof chartConfig }, '❌ Invalid chart config provided to quickchart provider');
    return null;
  }

  try {
    log.info(
      { 
        jobId,
        chartType: chartConfig.type,
        width,
        height,
        theme
      },
      '📊 Generating chart with QuickChart.io'
    );

    // Prepare request payload
    const payload = {
      chart: chartConfig,
      format: 'png',
      width,
      height,
      // Add background based on theme
      backgroundColor: theme === 'dark' ? '#1a1a2e' : '#ffffff'
    };

    // Make POST request to QuickChart
    const response = await axios.post(QUICKCHART_ENDPOINT, payload, {
      responseType: 'arraybuffer',
      timeout: 15000, // 15 seconds
      headers: {
        'Content-Type': 'application/json'
      }
    });

    if (!response.data || response.status !== 200) {
      log.warn(
        { jobId, status: response.status, contentLength: response.data?.length },
        '⚠️ QuickChart returned non-200 status'
      );
      return null;
    }

    const buffer = Buffer.from(response.data);

    // Optionally save to disk
    if (outputPath) {
      try {
        const dir = path.dirname(outputPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(outputPath, buffer);
        log.info(
          { jobId, outputPath, sizeKb: Math.round(buffer.length / 1024) },
          '✅ Chart saved to disk'
        );
      } catch (err) {
        log.warn(
          { jobId, outputPath, error: err.message },
          '⚠️ Failed to save chart to disk, but buffer is available'
        );
      }
    }

    log.info(
      { jobId, sizeKb: Math.round(buffer.length / 1024) },
      '✅ Chart generated successfully'
    );

    return buffer;

  } catch (err) {
    // Log error but never throw — let pipeline fall back gracefully
    const status = err.response?.status;
    const errorMessage = err.response?.data?.error || err.message;

    log.warn(
      {
        jobId,
        status,
        error: errorMessage,
        chartType: chartConfig.type
      },
      `⚠️ QuickChart API call failed: ${status ? `HTTP ${status}` : 'Network error'}`
    );

    return null;
  }
}

/**
 * Build a simple bar chart for comparing two values
 * Helper function for common use case
 * 
 * @param {Object} data - Chart data
 * @param {string} data.title - Chart title
 * @param {string} data.label1 - First bar label
 * @param {number} data.value1 - First bar value
 * @param {string} data.label2 - Second bar label
 * @param {number} data.value2 - Second bar value
 * @param {string} data.yAxisLabel - Y-axis label (e.g., "Price in USD")
 * 
 * @returns {Object} - Chart.js config object
 */
function buildComparisonChart(data) {
  return {
    type: 'bar',
    data: {
      labels: [data.label1, data.label2],
      datasets: [{
        label: data.yAxisLabel || 'Value',
        data: [data.value1, data.value2],
        backgroundColor: ['#FF6B6B', '#4ECDC4'],
        borderColor: ['#FF5252', '#3DB8B3'],
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          labels: { color: '#ffffff', font: { size: 14 } }
        },
        title: {
          display: true,
          text: data.title,
          color: '#ffffff',
          font: { size: 18, weight: 'bold' }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { color: '#aaaaaa' },
          grid: { color: '#333333' },
          title: {
            display: true,
            text: data.yAxisLabel || 'Value',
            color: '#ffffff'
          }
        },
        x: {
          ticks: { color: '#aaaaaa' },
          grid: { display: false }
        }
      }
    }
  };
}

/**
 * Build a simple line chart for trends over time
 * Helper function for common use case
 * 
 * @param {Object} data - Chart data
 * @param {string} data.title - Chart title
 * @param {string[]} data.labels - X-axis labels (e.g., time periods)
 * @param {number[]} data.values - Y-axis values
 * @param {string} data.yAxisLabel - Y-axis label
 * 
 * @returns {Object} - Chart.js config object
 */
function buildTrendChart(data) {
  return {
    type: 'line',
    data: {
      labels: data.labels,
      datasets: [{
        label: data.yAxisLabel || 'Trend',
        data: data.values,
        borderColor: '#FF6B6B',
        backgroundColor: 'rgba(255, 107, 107, 0.1)',
        borderWidth: 3,
        fill: true,
        tension: 0.4,
        pointBackgroundColor: '#FF6B6B',
        pointBorderColor: '#ffffff',
        pointBorderWidth: 2,
        pointRadius: 5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          labels: { color: '#ffffff', font: { size: 14 } }
        },
        title: {
          display: true,
          text: data.title,
          color: '#ffffff',
          font: { size: 18, weight: 'bold' }
        }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { color: '#aaaaaa' },
          grid: { color: '#333333' },
          title: {
            display: true,
            text: data.yAxisLabel || 'Value',
            color: '#ffffff'
          }
        },
        x: {
          ticks: { color: '#aaaaaa' },
          grid: { display: false }
        }
      }
    }
  };
}

/**
 * Build a pie chart for distribution/percentages
 * Helper function for common use case
 * 
 * @param {Object} data - Chart data
 * @param {string} data.title - Chart title
 * @param {string[]} data.labels - Category labels
 * @param {number[]} data.values - Values for each category
 * 
 * @returns {Object} - Chart.js config object
 */
function buildDistributionChart(data) {
  return {
    type: 'pie',
    data: {
      labels: data.labels,
      datasets: [{
        data: data.values,
        backgroundColor: [
          '#FF6B6B',
          '#4ECDC4',
          '#FFE66D',
          '#95E1D3',
          '#F38181',
          '#AA96DA'
        ],
        borderColor: '#1a1a2e',
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          position: 'right',
          labels: { color: '#ffffff', font: { size: 12 }, padding: 20 }
        },
        title: {
          display: true,
          text: data.title,
          color: '#ffffff',
          font: { size: 18, weight: 'bold' }
        }
      }
    }
  };
}

module.exports = {
  generateChart,
  buildComparisonChart,
  buildTrendChart,
  buildDistributionChart
};
