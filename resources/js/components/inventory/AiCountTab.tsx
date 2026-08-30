import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Sparkles, Trash2, UploadCloud, ClipboardList } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";

interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Detection {
  id: number;
  bbox: BoundingBox;
  confidence: number;
}

interface PendingCountItem {
  key: string;
  itemCode: string;
  itemName: string;
  systemQty: number;
  countedQty: number;
  unitCost: number;
}

const AiCountTab = () => {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [inventoryItems, setInventoryItems] = useState<any[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [detections, setDetections] = useState<Detection[]>([]);
  const [imageNaturalSize, setImageNaturalSize] = useState<{ width: number; height: number } | null>(null);

  const [matchedItemCode, setMatchedItemCode] = useState<string>("");
  const [countOverride, setCountOverride] = useState<number>(0);
  const [pendingItems, setPendingItems] = useState<PendingCountItem[]>([]);
  const [isCreatingStocktake, setIsCreatingStocktake] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    axios
      .get("/api/inventory-stock")
      .then((res) => {
        const raw = res.data;
        setInventoryItems(Array.isArray(raw) ? raw : raw?.data || raw?.items || []);
      })
      .catch(() => setInventoryItems([]));
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const drawDetections = (boxes: Detection[]) => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image) return;

    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(image, 0, 0);
    ctx.lineWidth = Math.max(2, image.naturalWidth / 400);
    ctx.font = `${Math.max(14, image.naturalWidth / 80)}px sans-serif`;
    ctx.textBaseline = "top";

    boxes.forEach((d) => {
      ctx.strokeStyle = "#22c55e";
      ctx.strokeRect(d.bbox.x, d.bbox.y, d.bbox.width, d.bbox.height);

      const label = `${d.id} · ${(d.confidence * 100).toFixed(0)}%`;
      const textWidth = ctx.measureText(label).width;
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(d.bbox.x, Math.max(0, d.bbox.y - 20), textWidth + 8, 20);
      ctx.fillStyle = "#052e16";
      ctx.fillText(label, d.bbox.x + 4, Math.max(0, d.bbox.y - 18));
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);
    setDetections([]);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleImageLoaded = () => {
    const image = imageRef.current;
    if (!image) return;
    setImageNaturalSize({ width: image.naturalWidth, height: image.naturalHeight });

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(image, 0, 0);
    }
  };

  const handleDetect = async () => {
    if (!selectedFile) return;

    setIsDetecting(true);
    setDetections([]);

    try {
      const formData = new FormData();
      formData.append("image", selectedFile);

      const res = await axios.post("/api/ai-count", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (!res.data?.success) {
        throw new Error(res.data?.error || "Detection failed");
      }

      const found: Detection[] = res.data.detections || [];
      setDetections(found);
      setCountOverride(found.length);
      drawDetections(found);

      toast({
        title: "Detection complete",
        description: `${found.length} candidate item${found.length === 1 ? "" : "s"} found. These are unidentified objects — confirm which MYMRP item they are below.`,
      });
    } catch (error: any) {
      toast({
        title: "AI counting failed",
        description:
          error?.response?.data?.error || error.message || "Could not reach the AI counting service.",
        variant: "destructive",
      });
    } finally {
      setIsDetecting(false);
    }
  };

  const handleAddToList = () => {
    const item = inventoryItems.find((i) => (i.item_code ?? i.itemCode) === matchedItemCode);
    if (!item) {
      toast({ title: "Pick an item", description: "Select which MYMRP item this detection matches.", variant: "destructive" });
      return;
    }
    if (countOverride < 0) {
      toast({ title: "Invalid quantity", description: "Count can't be negative.", variant: "destructive" });
      return;
    }

    setPendingItems((prev) => [
      ...prev,
      {
        key: `${item.item_code ?? item.itemCode}-${Date.now()}`,
        itemCode: item.item_code ?? item.itemCode,
        itemName: item.item_name ?? item.itemName,
        systemQty: Number(item.quantity_on_hand ?? 0),
        countedQty: countOverride,
        unitCost: Number(item.unit_cost ?? 0),
      },
    ]);

    setMatchedItemCode("");
  };

  const handleRemovePending = (key: string) => {
    setPendingItems((prev) => prev.filter((p) => p.key !== key));
  };

  const handleCreateDraftStocktake = async () => {
    if (pendingItems.length === 0) return;

    setIsCreatingStocktake(true);
    try {
      const items = pendingItems.map((p) => ({
        itemCode: p.itemCode,
        itemName: p.itemName,
        systemQty: p.systemQty,
        countedQty: p.countedQty,
        variance: p.countedQty - p.systemQty,
        varianceValue: (p.countedQty - p.systemQty) * p.unitCost,
        unitCost: p.unitCost,
        uom: "EA",
        counted: true,
      }));

      const { data } = await axios.post("/api/stocktakes", {
        name: `AI Count - ${new Date().toLocaleString()}`,
        status: "Draft",
        location: "All Locations",
        totalItems: items.length,
        countedItems: items.length,
        items,
      });

      toast({
        title: "Draft stocktake created",
        description: `${data.stocktake_no} created with ${items.length} item(s) from this AI count. Review it in Stocktakes before posting.`,
      });

      setPendingItems([]);
      setDetections([]);
      setSelectedFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);

      navigate("/inventory");
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.response?.data?.message || "Failed to create stocktake",
        variant: "destructive",
      });
    } finally {
      setIsCreatingStocktake(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" />
          AI Count
        </h3>
        <p className="text-sm text-muted-foreground">
          Upload a warehouse photo, let the AI detect candidate items, then confirm what they are and how many
          before adding them to a stocktake.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Upload a photo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <Input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="max-w-sm"
            />
            <Button onClick={handleDetect} disabled={!selectedFile || isDetecting}>
              {isDetecting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Detecting...
                </>
              ) : (
                <>
                  <UploadCloud className="h-4 w-4 mr-2" /> Detect items
                </>
              )}
            </Button>
          </div>

          {previewUrl && (
            <div className="border rounded-lg overflow-auto max-h-[520px] bg-muted/30 p-2">
              {/* The visible <img> drives natural size + onLoad; the canvas
                  on top is what actually renders (with boxes once detected)
                  so we don't need two overlapping elements post-detection. */}
              <img
                ref={imageRef}
                src={previewUrl}
                alt="Uploaded warehouse photo"
                className="hidden"
                onLoad={handleImageLoaded}
              />
              <canvas ref={canvasRef} className="max-w-full h-auto" />
            </div>
          )}

          {detections.length > 0 && (
            <Badge variant="outline" className="text-sm">
              {detections.length} candidate item{detections.length === 1 ? "" : "s"} detected — not yet matched to a MYMRP item code
            </Badge>
          )}
        </CardContent>
      </Card>

      {detections.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Confirm what was detected</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              The AI only knows it found {detections.length} object{detections.length === 1 ? "" : "s"} that look
              alike — it doesn't know which product that is yet. Pick the matching item and adjust the count if
              needed.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1 min-w-[260px]">
                <Label>Matches item</Label>
                <Select value={matchedItemCode} onValueChange={setMatchedItemCode}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select an item..." />
                  </SelectTrigger>
                  <SelectContent>
                    {inventoryItems.map((item) => (
                      <SelectItem key={item.id} value={item.item_code ?? item.itemCode}>
                        {(item.item_code ?? item.itemCode)} — {item.item_name ?? item.itemName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Count</Label>
                <Input
                  type="number"
                  min={0}
                  value={countOverride}
                  onChange={(e) => setCountOverride(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-24"
                />
              </div>
              <Button onClick={handleAddToList} disabled={!matchedItemCode}>
                Add to list
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {pendingItems.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">3. Review before creating a stocktake</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">System Qty</TableHead>
                  <TableHead className="text-right">AI Counted Qty</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendingItems.map((item) => (
                  <TableRow key={item.key}>
                    <TableCell className="font-mono">{item.itemCode}</TableCell>
                    <TableCell>{item.itemName}</TableCell>
                    <TableCell className="text-right">{item.systemQty}</TableCell>
                    <TableCell className="text-right font-medium">{item.countedQty}</TableCell>
                    <TableCell>
                      <Button variant="ghost" size="sm" onClick={() => handleRemovePending(item.key)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <div className="flex justify-end">
              <Button onClick={handleCreateDraftStocktake} disabled={isCreatingStocktake}>
                {isCreatingStocktake ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <ClipboardList className="h-4 w-4 mr-2" />
                )}
                Create draft stocktake
              </Button>
            </div>
            <p className="text-xs text-muted-foreground text-right">
              This only creates a Draft stocktake — nothing is posted to inventory until you review and complete it
              from the Stocktakes tab.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default AiCountTab;
