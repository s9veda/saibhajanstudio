import { query } from '../turso.js';
import { createJsonResponse, createErrorResponse } from '../http.js';
import type { Env } from '../env.js';

export async function trackVisitor(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    const body = await req.json();
    const { path, referrer, clientIp } = body;

    let ipAddress = clientIp;
    if (!ipAddress) {
      ipAddress = req.headers.get('cf-connecting-ip') || 
                  req.headers.get('x-forwarded-for') ||
                  'unknown';
    }

    const userRole = req.headers.get('x-user-role') || 'public';
    const userAgent = req.headers.get('user-agent');
    const pagePath = path || '/';

    const now = new Date().toISOString();
    
    await query(
      `INSERT INTO visitor_analytics (ip_address, user_agent, page_path, referrer, user_role, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [ipAddress, userAgent, pagePath, referrer, userRole, now],
      env
    );

    return new Response(null, { status: 204 });
  } catch (error) {
    console.error('Error tracking visitor:', error);
    // Don't fail - just log
    return new Response(null, { status: 204 });
  }
}

export async function getAnalyticsSummary(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'GET') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    const url = new URL(req.url);
    const days = parseInt(url.searchParams.get('days') || '30');

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const stats = await query(
      `SELECT 
        COUNT(*) as total_visits,
        COUNT(DISTINCT ip_address) as unique_visitors,
        COUNT(DISTINCT page_path) as unique_pages
       FROM visitor_analytics
       WHERE created_at >= ?`,
      [cutoffDate.toISOString()],
      env
    );

    const topPages = await query(
      `SELECT 
        page_path,
        COUNT(*) as visits
       FROM visitor_analytics
       WHERE created_at >= ?
       GROUP BY page_path
       ORDER BY visits DESC
       LIMIT 10`,
      [cutoffDate.toISOString()],
      env
    );

    const topReferrers = await query(
      `SELECT 
        referrer,
        COUNT(*) as visits
       FROM visitor_analytics
       WHERE created_at >= ? AND referrer IS NOT NULL
       GROUP BY referrer
       ORDER BY visits DESC
       LIMIT 10`,
      [cutoffDate.toISOString()],
      env
    );

    return createJsonResponse({
      summary: stats[0] ?? { total_visits: 0, unique_visitors: 0, unique_pages: 0 },
      topPages: topPages || [],
      topReferrers: topReferrers || [],
      period: { days, since: cutoffDate.toISOString() }
    });
  } catch (error) {
    console.error('Error fetching analytics summary:', error);
    return createErrorResponse('Failed to fetch analytics summary', 500);
  }
}

export async function getLocationMarkers(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'GET') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    const url = new URL(req.url);
    const days = parseInt(url.searchParams.get('days') || '30');

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const markers = await query(
      `SELECT 
        ip_address,
        COUNT(*) as visits,
        MAX(created_at) as last_visit
       FROM visitor_analytics
       WHERE created_at >= ?
       GROUP BY ip_address
       ORDER BY visits DESC
       LIMIT 100`,
      [cutoffDate.toISOString()],
      env
    );

    return createJsonResponse({
      markers: markers || [],
      period: { days, since: cutoffDate.toISOString() }
    });
  } catch (error) {
    console.error('Error fetching location markers:', error);
    return createErrorResponse('Failed to fetch location markers', 500);
  }
}
