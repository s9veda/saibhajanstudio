import { query } from '../turso.js';
import { createJsonResponse, createErrorResponse } from '../http.js';
import type { Env } from '../env.js';

interface FeedbackSubmission {
  feedback: string;
  category: 'bug' | 'feature' | 'improvement' | 'question' | 'other';
  email: string;
  userAgent?: string;
  url?: string;
}

const MAX_FEEDBACK_LENGTH = 5000;
const MAX_EMAIL_LENGTH = 255;

export async function submitFeedback(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    const body = await req.json();
    const { feedback, category, email, userAgent, url } = body as FeedbackSubmission;

    // Validate feedback
    if (!feedback || feedback.trim().length === 0) {
      return createErrorResponse('Feedback cannot be empty', 400);
    }

    if (feedback.length > MAX_FEEDBACK_LENGTH) {
      return createErrorResponse(
        `Feedback must be ${MAX_FEEDBACK_LENGTH} characters or less`,
        400
      );
    }

    // Validate category
    if (!category || !['bug', 'feature', 'improvement', 'question', 'other'].includes(category)) {
      return createErrorResponse('Invalid category', 400);
    }

    // Validate email
    if (!email || email.trim().length === 0) {
      return createErrorResponse('Email is required', 400);
    }

    const trimmedEmail = email.trim();
    if (trimmedEmail.length > MAX_EMAIL_LENGTH) {
      return createErrorResponse('Email is too long', 400);
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      return createErrorResponse('Invalid email address', 400);
    }

    // Get IP address from request headers
    const ipAddress = req.headers.get('cf-connecting-ip') ||
                      req.headers.get('x-forwarded-for') ||
                      'unknown';

    const now = new Date().toISOString();

    await query(
      `INSERT INTO feedback (feedback, category, email, ip_address, user_agent, url, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        feedback.trim().slice(0, MAX_FEEDBACK_LENGTH),
        category,
        trimmedEmail.slice(0, MAX_EMAIL_LENGTH),
        ipAddress.toString(),
        userAgent || req.headers.get('user-agent') || null,
        url || null,
        'new',
        now,
        now
      ],
      env
    );

    console.log('📝 Feedback received:', {
      category,
      feedback: feedback.substring(0, 100) + (feedback.length > 100 ? '...' : ''),
      email
    });

    return createJsonResponse({ message: 'Feedback submitted successfully' }, 201);
  } catch (error) {
    console.error('Error submitting feedback:', error);
    return createErrorResponse('Failed to submit feedback', 500);
  }
}

export async function getAllFeedback(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'GET') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    const url = new URL(req.url);
    const status = url.searchParams.get('status');
    const category = url.searchParams.get('category');
    const limit = parseInt(url.searchParams.get('limit') || '100');
    const offset = parseInt(url.searchParams.get('offset') || '0');

    let sql = 'SELECT * FROM feedback WHERE 1=1';
    const params: string[] = [];

    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }

    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }

    // Get total count
    const countResult = await query(
      sql.replace('SELECT *', 'SELECT COUNT(*) as total'),
      params,
      env
    );

    const total = (countResult[0]?.total as number) || 0;

    // Get paginated results
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(limit.toString(), offset.toString());

    const feedback = await query(sql, params, env);

    return createJsonResponse({
      total,
      feedback: feedback || [],
      pagination: { limit, offset }
    });
  } catch (error) {
    console.error('Error fetching feedback:', error);
    return createErrorResponse('Failed to fetch feedback', 500);
  }
}

export async function updateFeedback(req: Request, env: Env, id?: string): Promise<Response> {
  if (req.method !== 'PATCH') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    if (!id) {
      return createErrorResponse('Feedback ID is required', 400);
    }

    const body = await req.json();
    const { status, adminNotes } = body;

    if (status && !['new', 'in-progress', 'resolved', 'closed'].includes(status)) {
      return createErrorResponse('Invalid status', 400);
    }

    if (!status && !adminNotes) {
      return createErrorResponse('No updates provided', 400);
    }

    const now = new Date().toISOString();
    let sql = 'UPDATE feedback SET updated_at = ?';
    const params: string[] = [now];

    if (status) {
      sql += ', status = ?';
      params.push(status);
    }

    if (adminNotes !== undefined) {
      sql += ', admin_notes = ?';
      params.push(adminNotes.trim());
    }

    sql += ' WHERE id = ?';
    params.push(id);

    await query(sql, params, env);

    return createJsonResponse({ message: 'Feedback updated successfully' });
  } catch (error) {
    console.error('Error updating feedback:', error);
    return createErrorResponse('Failed to update feedback', 500);
  }
}

export async function deleteFeedback(req: Request, env: Env, id?: string): Promise<Response> {
  if (req.method !== 'DELETE') {
    return createErrorResponse('Method not allowed', 405);
  }

  try {
    if (!id) {
      return createErrorResponse('Feedback ID is required', 400);
    }

    await query('DELETE FROM feedback WHERE id = ?', [id], env);

    return createJsonResponse({ message: 'Feedback deleted successfully' });
  } catch (error) {
    console.error('Error deleting feedback:', error);
    return createErrorResponse('Failed to delete feedback', 500);
  }
}
