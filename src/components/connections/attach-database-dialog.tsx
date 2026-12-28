import {Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Label} from "@/components/ui/label";
import {FormEvent, useState} from "react";
import {getErrorText} from "@/platform/error-handling";

interface AttachDatabaseDialogProps {
    isOpen: boolean;
    onClose: () => void;
    /** Attaches the database; the dialog stays open and shows the error if it rejects. */
    onAttach: (path: string) => Promise<void>;
}

export function AttachDatabaseDialog({isOpen, onClose, onAttach}: AttachDatabaseDialogProps) {
    const [path, setPath] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    function close() {
        setPath("");
        setError(null);
        onClose();
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await onAttach(path.trim());
            close();
        } catch (e) {
            setError(getErrorText(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && !busy && close()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-lg font-medium">Attach Database</DialogTitle>
                </DialogHeader>
                <form onSubmit={submit}>
                    <Label htmlFor="db-path">Path or URL</Label>
                    <Input
                        id="db-path"
                        placeholder="https://blobs.duckdb.org/databases/stations.duckdb"
                        value={path}
                        onChange={(e) => setPath(e.target.value)}
                        className="mt-1"
                    />
                    {error && <p role="alert" className="mt-2 text-sm text-destructive break-words">{error}</p>}
                    <DialogFooter className="mt-6">
                        <Button type="button" variant="secondary" disabled={busy} onClick={close}>Cancel</Button>
                        <Button type="submit" disabled={busy || !path.trim()}>{busy ? "Attaching…" : "Attach"}</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
