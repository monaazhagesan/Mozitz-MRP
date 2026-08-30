<?php

namespace App\Http\Controllers;

use GuzzleHttp\Client;
use GuzzleHttp\Exception\GuzzleException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

class AiCountController extends Controller
{
    public function __construct()
    {
        $this->middleware('web');
    }

    /**
     * Proxies an uploaded warehouse photo to the self-hosted AI service and
     * returns its detections as-is. The AI service never touches inventory
     * data — this endpoint only stores the image (so the frontend doesn't
     * need to re-upload it) and forwards bytes for detection.
     */
    public function count(Request $request)
    {
        $request->validate([
            'image' => 'required|image|mimes:jpg,jpeg,png,webp|max:10240',
        ]);

        $file = $request->file('image');
        $path = $file->store('ai-counts', 'local');

        $config = config('services.ai_count');

        try {
            $client = new Client(['timeout' => $config['timeout']]);

            $headers = [];
            if (!empty($config['key'])) {
                $headers['X-Internal-Api-Key'] = $config['key'];
            }

            $response = $client->post(rtrim($config['url'], '/') . '/api/v1/count', [
                'headers' => $headers,
                'multipart' => [
                    [
                        'name' => 'image',
                        'contents' => fopen($file->getRealPath(), 'r'),
                        'filename' => $file->getClientOriginalName(),
                        'headers' => ['Content-Type' => $file->getClientMimeType()],
                    ],
                ],
            ]);

            $result = json_decode((string) $response->getBody(), true);
        } catch (GuzzleException $e) {
            Log::error('AI Count service request failed', ['error' => $e->getMessage()]);

            Storage::disk('local')->delete($path);

            return response()->json([
                'success' => false,
                'error' => 'The AI counting service is unavailable. Please try again shortly.',
            ], 503);
        }

        $result['image_path'] = $path;
        $result['image_url'] = route('ai-count.image', ['path' => basename($path)]);

        return response()->json($result);
    }

    /**
     * Streams back a previously-uploaded AI Count image so the frontend can
     * display it without needing to re-upload after the detection call.
     */
    public function image(string $path)
    {
        $fullPath = 'ai-counts/' . basename($path);

        if (!Storage::disk('local')->exists($fullPath)) {
            abort(404, 'Image not found');
        }

        return Storage::disk('local')->response($fullPath);
    }
}
