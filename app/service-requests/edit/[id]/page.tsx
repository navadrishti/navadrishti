'use client'
import { toast } from 'sonner'
import { readApiError } from '@/lib/user-facing-error'
import { getClientSessionToken } from '@/lib/client-session';

import React, { useState, useEffect, use } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Loader2 } from 'lucide-react'

import { Header } from '@/components/header'
import { useAuth } from '@/lib/auth-context'
import { SERVICE_REQUEST_CATEGORIES } from '@/lib/categories'
import { parseJsonObject } from '@/lib/utils'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { StyledSelect } from '@/components/ui/styled-select'
import { Textarea } from '@/components/ui/textarea'

type UploadProgressState = {
  active: boolean
  current: number
  total: number
}

const isValidPositiveInteger = (value: string) => /^\d+$/.test(value.trim()) && Number(value) > 0

export default function EditServiceRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params)
  const router = useRouter()
  const { user } = useAuth()
  const userId = user?.id
  const userType = user?.user_type
  const [loading, setLoading] = useState(true)
  const [userServiceRequest, setUserServiceRequest] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [mainUploadProgress, setMainUploadProgress] = useState<UploadProgressState | null>(null)
  const [formData, setFormData] = useState({
    projectId: '',
    project_title: '',
    project_description: '',
    project_location: '',
    project_expected_beneficiaries: '',
    project_valid_until: '',
    project_timeline: '',
    project_category: '',
    title: '',
    description: '',
    images: '',
    request_type: '',
    category: '',
    location: '',
    urgency: 'medium',
    timeline: '',
    budget: 'Not specified',
    estimated_budget: '',
    beneficiary_count: '1',
    impact_description: '',
    contactInfo: 'email',
    target_amount: '',
    target_quantity: '',
    current_amount: '',
    current_quantity: '',
    material_items: '',
    skill_role: '',
    skill_duration: '',
    infrastructure_scope: ''
  })

  useEffect(() => {
    if (!userId) {
      router.push('/login')
      return
    }
    if (userType !== 'ngo') {
      toast.error('Access Denied', { description: 'Only NGOs can edit needs' })
      router.push('/service-requests')
    }
  }, [router, userId, userType])

  useEffect(() => {
    if (!userId || !resolvedParams.id) return

    const fetchRequest = async () => {
      try {
        const token = getClientSessionToken()
        const response = await fetch(`/api/service-requests/${resolvedParams.id}`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        const data = await response.json()

        if (!data.success) {
          toast.error('Error', { description: readApiError(data, 'Failed to fetch need details') })
          router.push('/service-requests')
          return
        }

        const req = data.data
        const userOwnsServiceRequest = req.ngo_id === userId 

        if (!userOwnsServiceRequest) {
          toast.error('Error', { description: readApiError(data, 'You don’t have authorization required to access this page.') })
          router.replace('/service-requests')
          return
        }

        setUserServiceRequest(true)

        const requirements = parseJsonObject(req.requirements)

        const requestProject = req.project || requirements?.project?.project || null
        const projectCategory = req.category || requirements?.project_category || requestProject?.category || ''

        setFormData({
          projectId: requestProject?.id || '',
          project_title: requestProject?.title || '',
          project_description: requestProject?.description || '',
          project_location: requestProject?.exact_address || requestProject?.location || req.location || '',
          project_timeline: requestProject?.timeline || requirements.timeline || req.timeline || '',
          project_expected_beneficiaries: String(requestProject?.expected_beneficiaries || requirements?.beneficiary_count || ''),
          project_valid_until: requestProject?.valid_until || requirements?.project_valid_until || '',
          project_category: projectCategory,
          title: req.title || '',
          description: req.description || '',
          images: Array.isArray(req.images) ? req.images.join('\n') : String(req.images || requirements?.images || req.image_url || ''),
          request_type: requirements.request_type || req.category || '',
          category: req.category || '',
          location: req.location || requestProject?.exact_address || requestProject?.location || '',
          urgency: req.urgency_level || 'medium',
          timeline: requirements.timeline || req.timeline || requestProject?.timeline || '',
          budget: requirements.budget || 'Not specified',
          estimated_budget: requirements.estimated_budget || '',
          beneficiary_count: String(
            req.beneficiary_count ?? requirements.beneficiary_count ?? 1
          ),
          impact_description: requirements.impact_description || '',
          contactInfo: requirements.contactInfo || 'email',
          target_amount: req.target_amount != null ? String(req.target_amount) : '',
          target_quantity: req.target_quantity != null ? String(req.target_quantity) : '',
          current_amount: req.current_amount != null ? String(req.current_amount) : '',
          current_quantity: req.current_quantity != null ? String(req.current_quantity) : '',
          material_items: requirements?.category_details?.material_items || '',
          skill_role: requirements?.category_details?.skill_role || '',
          skill_duration: requirements?.category_details?.skill_duration || '',
          infrastructure_scope: requirements?.category_details?.infrastructure_scope || ''
        })
      } catch {
        toast.error('Error', { description: 'Failed to fetch need details' })
        router.push('/service-requests')
      } finally {
        setLoading(false)
      }
    }

    fetchRequest()
  }, [resolvedParams.id, router, userId])

  const handleInput = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const parseImageUrls = (value: string) => {
    return value
      .split(/[\n,]/)
      .map((item) => item.trim())
      .filter(Boolean)
  }

  const appendImageUrls = (currentValue: string, urls: string[]) => {
    if (urls.length === 0) return currentValue
    return [...parseImageUrls(currentValue), ...urls].join('\n')
  }

  const removeImageUrl = (currentValue: string, urlToRemove: string) => {
    return parseImageUrls(currentValue).filter((url) => url !== urlToRemove).join('\n')
  }

  const handleUpload = async (
    files: FileList | null,
    onProgress?: (current: number, total: number) => void
  ) => {
    if (!files || files.length === 0) return { urls: [] as string[], failures: [] as string[] }

    const token = getClientSessionToken()
    const urls: string[] = []
    const failures: string[] = []
    const total = Array.from(files).length
    let completed = 0

    for (const file of Array.from(files)) {
      try {
        const uploadData = new FormData()
        uploadData.append('file', file)

        const response = await fetch('/api/upload', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: uploadData
        })

        const data = await response.json()
        if (!response.ok || !data.success || !data.data?.url) {
          throw new Error(readApiError(data, 'Failed to upload image'))
        }

        urls.push(data.data.url)
      } catch {
        failures.push(file.name)
      } finally {
        completed += 1
        onProgress?.(completed, total)
      }
    }

    return { urls, failures }
  }

  const handleMainNeedUpload = async (files: FileList | null) => {
    const total = files?.length || 0
    if (total > 0) {
      setMainUploadProgress({ active: true, current: 0, total })
    }

    const result = await handleUpload(files, (current, totalCount) => {
      setMainUploadProgress({ active: true, current, total: totalCount })
    })

    if (total > 0) {
      setMainUploadProgress({ active: false, current: total, total })
    }
    if (result.urls.length > 0) {
      setFormData((prev) => ({ ...prev, images: appendImageUrls(prev.images, result.urls) }))
    }
    if (result.failures.length > 0) {
      toast.error('Partial Upload Failure', { description: `${result.failures.length} image(s) could not be uploaded for the main need.` })
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const isBlank = (value: unknown) => !String(value ?? '').trim()

    if ([formData.title, formData.description, formData.request_type, formData.budget, formData.impact_description, formData.contactInfo].some(isBlank)) {
      toast.error('Validation Error', { description: 'Every main need field must be filled.' })
      return
    }

    if (String(formData.title).trim().length < 3) {
      toast.error('Validation Error', { description: 'Need title must be at least 3 characters.' })
      return
    }

    if (String(formData.description).trim().length < 20) {
      toast.error('Validation Error', { description: 'Description must be at least 20 characters.' })
      return
    }

    const trimmedTimeline = String(formData.timeline || formData.project_timeline || '').trim()
    if (trimmedTimeline.toLowerCase() === 'anytime') {
      toast.error('Validation Error', { description: 'Timeline cannot be "Anytime"; provide a duration or a date.' })
      return
    }
    if (trimmedTimeline.length < 2) {
      toast.error('Validation Error', { description: 'Timeline must be at least 2 characters.' })
      return
    }

    if (!isValidPositiveInteger(formData.beneficiary_count)) {
      toast.error('Validation Error', { description: 'Beneficiary count must be a positive whole number.' })
      return
    }

    if (!SERVICE_REQUEST_CATEGORIES.includes(formData.request_type)) {
      toast.error('Validation Error', { description: 'Select a valid need type.' })
      return
    }

    setSubmitting(true)

    const details = {
      material_items: formData.material_items,
      skill_role: formData.skill_role,
      skill_duration: formData.skill_duration,
      infrastructure_scope: formData.infrastructure_scope
    }

    try {
      const token = getClientSessionToken()

      const response = await fetch(`/api/service-requests/${resolvedParams.id}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ...formData,
          location: formData.location || formData.project_location,
          timeline: formData.timeline || formData.project_timeline,
          images: parseImageUrls(formData.images),
          category: formData.project_category,
          project_category: formData.project_category,
          projectId: formData.projectId || undefined,
          estimated_budget: formData.budget,
          details
        })
      })

      const data = await response.json()
      if (data.success) {
        toast.success('Success', { description: 'Need updated successfully' })
        router.push('/service-requests?view=my-requests')
      } else {
        toast.error('Error', { description: readApiError(data, 'Failed to update need') })
      }
    } catch {
      toast.error('Error', { description: 'Failed to update need' })
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />

      {userServiceRequest && 
        <div className="container mx-auto px-4 py-6 sm:py-8">
          <div className="mb-6">
            <Button variant="ghost" onClick={() => router.back()} className="w-full justify-start px-0 text-udaan-blue hover:text-gram-ink hover:bg-transparent active:bg-transparent focus-visible:bg-transparent focus-visible:ring-0 sm:w-auto">
              <ArrowLeft size={20} className="mr-2" />
              Back
            </Button>
          </div>

          <div className="mx-auto w-full max-w-4xl">
            <Card>
              <CardHeader>
                <CardTitle className="text-2xl">Edit Execution Need</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div>
                    <Label htmlFor="title">Need Title *</Label>
                    <Input id="title" value={formData.title} onChange={(e) => handleInput('title', e.target.value)} required />
                  </div>

                  <div>
                    <Label htmlFor="description">Description *</Label>
                    <Textarea id="description" value={formData.description} onChange={(e) => handleInput('description', e.target.value)} rows={4} required />
                  </div>

                  <div>
                    <Label htmlFor="images">Images</Label>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                      <label className="inline-flex items-center px-4 py-2 border border-gray-300 rounded-md cursor-pointer hover:bg-gram-page focus:outline-none focus:ring-2 focus:ring-udaan-blue/30">
                        Choose files
                        <input id="main-need-images" type="file" accept="image/*" multiple className="sr-only" onChange={(event) => void handleMainNeedUpload(event.target.files)} />
                      </label>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="text-sm text-gray-600">{parseImageUrls(formData.images).length > 0 ? `${parseImageUrls(formData.images).length} file(s) selected` : 'No files chosen'}</span>
                        {mainUploadProgress?.active && (
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200 sm:w-40">
                              <div
                                className="h-full rounded-full bg-udaan-blue transition-all"
                                style={{ width: `${Math.max(5, (mainUploadProgress.current / Math.max(1, mainUploadProgress.total)) * 100)}%` }}
                              />
                            </div>
                            <span className="shrink-0 text-xs text-gray-500">{mainUploadProgress.current}/{mainUploadProgress.total}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {parseImageUrls(formData.images).length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-3">
                        {parseImageUrls(formData.images).map((url) => (
                          <div key={url} className="relative h-20 w-20 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
                            {/* eslint-disable-next-line @next/next/no-img-element -- previews freshly uploaded URLs that may not match images.remotePatterns */}
                            <img src={url} alt="uploaded" className="h-full w-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setFormData((prev) => ({ ...prev, images: removeImageUrl(prev.images, url) }))}
                              className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white hover:bg-red-600"
                              aria-label="Remove image"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">Leave blank to show the no-image placeholder on request cards.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="request_type">Need Type *</Label>
                      <StyledSelect
                        value={formData.request_type}
                        options={SERVICE_REQUEST_CATEGORIES}
                        placeholder="Select need type"
                        onValueChange={(value) => {
                          handleInput('request_type', value)
                          handleInput('category', value)
                        }}
                      />
                    </div>

                    <div>
                      <Label htmlFor="beneficiary_count">Beneficiary Count *</Label>
                      <Input
                        id="beneficiary_count"
                        type="number"
                        min="1"
                        step="1"
                        value={formData.beneficiary_count}
                        onChange={(e) => handleInput('beneficiary_count', e.target.value)}
                        placeholder="e.g., 300"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="impact_description">Impact Description *</Label>
                    <Textarea
                      id="impact_description"
                      value={formData.impact_description}
                      onChange={(e) => handleInput('impact_description', e.target.value)}
                      rows={3}
                      required
                    />
                  </div>

                  {formData.request_type === 'Material Need' && (
                    <div className="rounded-lg border p-4 space-y-4">
                      <div>
                        <h3 className="font-semibold">Material Details</h3>
                        <p className="text-sm text-muted-foreground">Describe the exact items and delivery quantity.</p>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <Label htmlFor="material_items">Items Needed *</Label>
                          <Input id="material_items" value={formData.material_items} onChange={(e) => handleInput('material_items', e.target.value)} placeholder="e.g., books, notebooks, uniforms" required />
                        </div>
                      </div>
                    </div>
                  )}

                  {formData.request_type === 'Skill / Service Need' && (
                    <div className="rounded-lg border p-4 space-y-4">
                      <div>
                        <h3 className="font-semibold">Skill / Service Details</h3>
                        <p className="text-sm text-muted-foreground">Define the role, headcount, and duration clearly.</p>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <Label htmlFor="skill_role">Role Needed *</Label>
                          <Input id="skill_role" value={formData.skill_role} onChange={(e) => handleInput('skill_role', e.target.value)} placeholder="e.g., Mathematics teacher" required />
                        </div>
                        <div className="md:col-span-2">
                          <Label htmlFor="skill_duration">Duration *</Label>
                          <Input id="skill_duration" value={formData.skill_duration} onChange={(e) => handleInput('skill_duration', e.target.value)} placeholder="e.g., 1 month" required />
                        </div>
                      </div>
                    </div>
                  )}

                  {formData.request_type === 'Infrastructure Project' && (
                    <div className="rounded-lg border p-4 space-y-4">
                      <div>
                        <h3 className="font-semibold">Infrastructure Scope</h3>
                        <p className="text-sm text-muted-foreground">Summarize the execution scope and budget target.</p>
                      </div>
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="md:col-span-2">
                          <Label htmlFor="infrastructure_scope">Scope *</Label>
                          <Textarea id="infrastructure_scope" value={formData.infrastructure_scope} onChange={(e) => handleInput('infrastructure_scope', e.target.value)} placeholder="e.g., Build two classrooms and one washroom block." rows={3} required />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-3 pt-4 sm:flex-row">
                    <Button type="submit" disabled={submitting} className="w-full flex-1">
                      {submitting ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Updating...
                        </>
                      ) : (
                        'Update Need'
                      )}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => router.back()} className="w-full flex-1">
                      Cancel
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        </div>
      }
    </div>
  )
}
