'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';

const CODE = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export default function VerifyIndexPage() {
  const router = useRouter();
  const [code, setCode] = React.useState('');
  const norm = code.trim().toUpperCase().replace(/\s/g, '');
  return (
    <Card>
      <CardHeader>
        <CardTitle>Verificar un informe de ensayo</CardTitle>
        <CardDescription>
          Ingrese el código de verificación impreso en el informe (formato XXXX-XXXX-XXXX) o escanee
          su código QR.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (CODE.test(norm)) router.push(`/verificar/${norm}`);
          }}
        >
          <div className="flex-1">
            <Field label="Código de verificación" htmlFor="vcode">
              <Input
                id="vcode"
                autoFocus
                placeholder="ABCD-EFGH-JKLM"
                className="font-mono uppercase"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" disabled={!CODE.test(norm)}>
            <Search /> Verificar
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
